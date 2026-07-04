import { Router } from 'express';
import { chat, visionChat } from '../llm/provider.js';
import { buildPrompt } from '../llm/prompts.js';
import { getCustomPrompts } from '../config.js';
import { readJson, writeJson } from '../store/jsonStore.js';
import path from 'node:path';
import { config } from '../config.js';

const router = Router();

const sessionsFile = path.join(config.dataDir, 'essay-sessions.json');

function loadSessions() {
  return readJson(sessionsFile, []);
}

function saveSessions(sessions) {
  writeJson(sessionsFile, sessions);
}

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function findOrCreateSession(sessions, sessionId) {
  let session = sessions.find(s => s.id === sessionId);
  if (!session) {
    session = { id: sessionId || makeId(), title: '新会话', createdAt: new Date().toISOString(), messages: [] };
    sessions.unshift(session);
  }
  return session;
}

function sessionToMessages(session) {
  // session.messages 中 imageUrl 表示图片消息
  return session.messages.map(m => {
    if (m.imageUrl) {
      return { role: m.role, content: [
        { type: 'text', text: m.content },
        { type: 'image_url', image_url: { url: m.imageUrl } },
      ]};
    }
    return { role: m.role, content: m.content };
  });
}

async function generateTitle(userContent) {
  const prompt = `根据以下考研作文题目或范文开头，生成一个简短标题（不超过20字），只需输出标题本身，不要任何解释：\n${String(userContent).slice(0, 200)}`;
  try {
    const title = await chat(prompt);
    return title.replace(/\n/g, '').slice(0, 20).trim() || '作文会话';
  } catch {
    return '作文会话';
  }
}

// ── 基础 CRUD ───────────────────────────────────────────────────────────────

// GET /api/essay/sessions
router.get('/sessions', (req, res) => {
  const sessions = loadSessions();
  res.json({ sessions: sessions.map(s => ({
    id: s.id, title: s.title, createdAt: s.createdAt, messageCount: s.messages.length,
  })) });
});

// POST /api/essay/sessions
router.post('/sessions', (req, res) => {
  const sessions = loadSessions();
  const session = { id: makeId(), title: '新会话', createdAt: new Date().toISOString(), messages: [] };
  sessions.unshift(session);
  saveSessions(sessions);
  res.json({ id: session.id, title: session.title, createdAt: session.createdAt });
});

// DELETE /api/essay/sessions/:id
router.delete('/sessions/:id', (req, res) => {
  const sessions = loadSessions().filter(s => s.id !== req.params.id);
  saveSessions(sessions);
  res.json({ ok: true });
});

// DELETE /api/essay/sessions/clear-all — 清空所有会话
router.delete('/sessions/clear-all', (req, res) => {
  saveSessions([]);
  res.json({ ok: true });
});

// GET /api/essay/sessions/:id/messages
router.get('/sessions/:id/messages', (req, res) => {
  const sessions = loadSessions();
  const session = sessions.find(s => s.id === req.params.id);
  if (!session) return res.status(404).json({ error: 'session not found' });
  res.json({ messages: session.messages });
});

// ── 通用多轮对话 ─────────────────────────────────────────────────────────────

// POST /api/essay/continue
// 请求体: { sessionId, history?, content, imageUrl?, pendingMsgId? }
router.post('/continue', async (req, res) => {
  const { sessionId, history = [], content, imageUrl, pendingMsgId } = req.body || {};
  if (!content && !imageUrl) return res.status(400).json({ error: 'content or imageUrl required' });

  const sessions = loadSessions();
  const session = findOrCreateSession(sessions, sessionId);

  // 把前端传来的 history 与本地 history 合并去重（以本地为主，补充前端有但本地没有的）
  const localIds = new Set(session.messages.map(m => m.id || ''));
  const missing = history.filter(m => m.id && !localIds.has(m.id));
  const mergedMessages = [...session.messages, ...missing];

  // 若 pendingMsgId 已存在（前端乐观更新 + history 重复），跳过重复添加
  const mergedIds = new Set(mergedMessages.map(m => m.id || ''));
  if (!mergedIds.has(pendingMsgId)) {
    mergedMessages.push({ id: pendingMsgId || makeId(), role: 'user', content: content || '', imageUrl: imageUrl || null });
  }
  session.messages = mergedMessages;
  saveSessions(sessions);

  // system prompt
  const systemPrompt = `你是一个考研英语作文辅导老师，擅长分析题目、给出写作思路、推荐高分句式和词汇短语，并按要求生成范文。

输出格式要求：
- 模块标题用 <h3>【模块名】</h3> 包裹
- 段落正文用 <p>...</p> 包裹
- 编号列表用 <ol><li>...</li></ol>，无序要点用 <ul><li>...</li></ul>
- 强调用 <strong>...</strong>，英文单词/短语可加 <code>...</code>
- 表格用 <table><thead><tr><th>...</th></tr></thead><tbody><tr><td>...</td></tr></tbody></table>
- 严禁输出 Markdown 语法（**加粗**、# 标题、- 列表、\`\`\`代码块）
- 严禁输出 <script>、<style>、<iframe> 等危险标签`;

  // 构建 LLM messages（包含完整对话历史，实现多轮对话）
  const llmMessages = [{ role: 'system', content: systemPrompt }];
  for (const m of mergedMessages) {
    if (m.imageUrl) {
      llmMessages.push({ role: m.role, content: [
        { type: 'text', text: m.content },
        { type: 'image_url', image_url: { url: m.imageUrl } },
      ]});
    } else {
      llmMessages.push({ role: m.role, content: m.content });
    }
  }

  try {
    const result = await (imageUrl ? visionChat(llmMessages) : chat(llmMessages));

    // 追加 assistant message
    const assistantMsg = { id: makeId(), role: 'assistant', content: result };
    session.messages.push(assistantMsg);

    // 首次消息后生成标题
    if (session.title === '新会话') {
      session.title = await generateTitle(content || imageUrl || '作文');
      saveSessions(sessions);
      return res.json({ result, sessionId: session.id, title: session.title, messages: session.messages });
    }

    saveSessions(sessions);
    res.json({ result, sessionId: session.id, messages: session.messages });
  } catch (e) {
    // LLM 调用失败，回滚 user message
    session.messages = session.messages.filter(m => m.id !== userMsg.id);
    saveSessions(sessions);
    res.status(500).json({ error: e.message });
  }
});

// ── 题目拆解 ────────────────────────────────────────────────────────────────

// POST /api/essay/decompose
router.post('/decompose', async (req, res) => {
  const { sessionId, topic, history = [] } = req.body || {};
  if (!topic) return res.status(400).json({ error: 'topic required' });

  const sessions = loadSessions();
  const session = findOrCreateSession(sessions, sessionId);

  const userMsg = { id: makeId(), role: 'user', content: `题目：${topic}`, imageUrl: null };
  session.messages.push(userMsg);
  saveSessions(sessions);

  const systemPrompt = '你是一个考研英语作文辅导老师，擅长分析题目、给出写作思路、推荐高分句式和词汇短语，并按要求生成范文。';
  const prompt = buildPrompt('decomposeEssay', { topic }, getCustomPrompts());

  // 构建带 history 的 messages
  const llmMessages = [{ role: 'system', content: systemPrompt }];
  for (const m of session.messages.slice(0, -1)) {
    if (m.imageUrl) {
      llmMessages.push({ role: m.role, content: [
        { type: 'text', text: m.content },
        { type: 'image_url', image_url: { url: m.imageUrl } },
      ]});
    } else {
      llmMessages.push({ role: m.role, content: m.content });
    }
  }
  llmMessages.push({ role: 'user', content: prompt });

  try {
    const result = await chat(prompt, systemPrompt);
    const assistantMsg = { id: makeId(), role: 'assistant', content: result };
    session.messages.push(assistantMsg);

    if (session.title === '新会话') {
      session.title = await generateTitle(topic);
      saveSessions(sessions);
      return res.json({ result, sessionId: session.id, title: session.title });
    }
    saveSessions(sessions);
    res.json({ result, sessionId: session.id });
  } catch (e) {
    session.messages = session.messages.filter(m => m.id !== userMsg.id);
    saveSessions(sessions);
    res.status(500).json({ error: e.message });
  }
});

// ── 生成范文 ────────────────────────────────────────────────────────────────

// POST /api/essay/generate
router.post('/generate', async (req, res) => {
  const { sessionId, topic, requirements, history = [] } = req.body || {};
  if (!topic) return res.status(400).json({ error: 'topic required' });

  const sessions = loadSessions();
  const session = findOrCreateSession(sessions, sessionId);

  const userMsg = { id: makeId(), role: 'user', content: `生成范文：${topic}${requirements ? '\n要求：' + requirements : ''}`, imageUrl: null };
  session.messages.push(userMsg);
  saveSessions(sessions);

  const systemPrompt = '你是一个考研英语作文辅导老师，擅长分析题目、给出写作思路、推荐高分句式和词汇短语，并按要求生成范文。';
  const prompt = buildPrompt('generateEssay', { topic, requirements: requirements || '' }, getCustomPrompts());

  try {
    const result = await chat(prompt, systemPrompt);
    const assistantMsg = { id: makeId(), role: 'assistant', content: result };
    session.messages.push(assistantMsg);

    if (session.title === '新会话') {
      session.title = await generateTitle(topic);
      saveSessions(sessions);
      return res.json({ result, sessionId: session.id, title: session.title });
    }
    saveSessions(sessions);
    res.json({ result, sessionId: session.id });
  } catch (e) {
    session.messages = session.messages.filter(m => m.id !== userMsg.id);
    saveSessions(sessions);
    res.status(500).json({ error: e.message });
  }
});

// ── 解析范文（文本） ────────────────────────────────────────────────────────

// POST /api/essay/analyze
router.post('/analyze', async (req, res) => {
  const { sessionId, essay, history = [] } = req.body || {};
  if (!essay) return res.status(400).json({ error: 'essay required' });

  const sessions = loadSessions();
  const session = findOrCreateSession(sessions, sessionId);

  const userMsg = { id: makeId(), role: 'user', content: `分析范文：\n${essay}`, imageUrl: null };
  session.messages.push(userMsg);
  saveSessions(sessions);

  const systemPrompt = '你是一个英语老师。用户会上传考研英语的范文，请你翻译篇范文，解释其中的优点和高级词汇，并回答用户的问题。';
  const prompt = buildPrompt('analyzeEssay', { essay }, getCustomPrompts());

  try {
    const result = await chat(prompt, systemPrompt);
    const assistantMsg = { id: makeId(), role: 'assistant', content: result };
    session.messages.push(assistantMsg);

    if (session.title === '新会话') {
      session.title = await generateTitle(essay);
      saveSessions(sessions);
      return res.json({ result, sessionId: session.id, title: session.title });
    }
    saveSessions(sessions);
    res.json({ result, sessionId: session.id });
  } catch (e) {
    session.messages = session.messages.filter(m => m.id !== userMsg.id);
    saveSessions(sessions);
    res.status(500).json({ error: e.message });
  }
});

// ── 解析范文图片（多模态） ───────────────────────────────────────────────────

// POST /api/essay/analyze-image
router.post('/analyze-image', async (req, res) => {
  const { sessionId, imageUrl, history = [] } = req.body || {};
  if (!imageUrl) return res.status(400).json({ error: 'imageUrl required' });

  const sessions = loadSessions();
  const session = findOrCreateSession(sessions, sessionId);

  const userMsg = { id: makeId(), role: 'user', content: '请分析这张范文图片', imageUrl };
  session.messages.push(userMsg);
  saveSessions(sessions);

  const systemPrompt = '你是一个英语老师。用户会上传考研英语的范文图片，请你翻译范文，解释其中的优点和高级词汇，并回答用户的问题。';

  const messages = [
    { role: 'system', content: systemPrompt },
    ...sessionToMessages(session).slice(0, -1),
    { role: 'user', content: [
      { type: 'text', text: '请分析这张图片中的范文，翻译全文，标注亮点词汇和句式，并回答我的问题。' },
      { type: 'image_url', image_url: { url: imageUrl } },
    ]},
  ];

  try {
    const result = await visionChat(messages);
    const assistantMsg = { id: makeId(), role: 'assistant', content: result };
    session.messages.push(assistantMsg);

    if (session.title === '新会话') {
      session.title = await generateTitle('图片范文分析');
      saveSessions(sessions);
      return res.json({ result, sessionId: session.id, title: session.title });
    }
    saveSessions(sessions);
    res.json({ result, sessionId: session.id });
  } catch (e) {
    session.messages = session.messages.filter(m => m.id !== userMsg.id);
    saveSessions(sessions);
    res.status(500).json({ error: e.message });
  }
});

// ── 图片 OCR 识别（题目/范文图片 → 结构化内容+分析） ─────────────────────────

// POST /api/essay/analyze-image-full
// mode: 'topic' | 'essay'
router.post('/analyze-image-full', async (req, res) => {
  const { sessionId, imageUrl, mode, history = [] } = req.body || {};
  if (!imageUrl) return res.status(400).json({ error: 'imageUrl required' });
  if (!['topic', 'essay'].includes(mode)) return res.status(400).json({ error: 'mode required: topic or essay' });

  const sessions = loadSessions();
  const session = findOrCreateSession(sessions, sessionId);

  const userMsg = { id: makeId(), role: 'user', content: mode === 'topic' ? '请识别这张题目图片' : '请识别这张范文图片', imageUrl };
  session.messages.push(userMsg);
  saveSessions(sessions);

  const prompt = mode === 'topic'
    ? buildPrompt('extractTopicFromImage', {}, getCustomPrompts())
    : buildPrompt('extractEssayFromImage', {}, getCustomPrompts());

  const messages = [
    { role: 'system', content: mode === 'topic'
      ? '你是一个考研英语作文辅导老师，擅长识别图片中的题目并分析。'
      : '你是一个英语老师，擅长识别图片中的范文并分析。' },
    ...sessionToMessages(session).slice(0, -1),
    { role: 'user', content: [
      { type: 'text', text: prompt },
      { type: 'image_url', image_url: { url: imageUrl } },
    ]},
  ];

  try {
    const result = await visionChat(messages);
    const assistantMsg = { id: makeId(), role: 'assistant', content: result };
    session.messages.push(assistantMsg);

    if (session.title === '新会话') {
      session.title = await generateTitle(mode === 'topic' ? '题目图片识别' : '范文图片识别');
      saveSessions(sessions);
      return res.json({ result, sessionId: session.id, title: session.title });
    }
    saveSessions(sessions);
    res.json({ result, sessionId: session.id });
  } catch (e) {
    session.messages = session.messages.filter(m => m.id !== userMsg.id);
    saveSessions(sessions);
    res.status(500).json({ error: e.message });
  }
});

export default router;
