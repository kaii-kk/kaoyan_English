console.log('essay.js loaded');
let sessions = [];
let activeSessionId = null;
let currentMessages = []; // { id, role, content, imageUrl? }
let pendingImageUrl = null; // image awaiting send in input area
let essayPrompts = {}; // 从 config 加载的作文辅助提示词模板

// 翻译引擎记忆
const STORAGE_KEY_ENGINE = 'lastTranslateEngine';
function loadLastEngine() { return localStorage.getItem(STORAGE_KEY_ENGINE); }
function saveLastEngine(engine) { localStorage.setItem(STORAGE_KEY_ENGINE, engine); }

// ── API ───────────────────────────────────────────────────────────────────

const essayApi = {
  getSessions: () => api.get('/api/essay/sessions'),
  createSession: () => api.post('/api/essay/sessions', {}),
  deleteSession: (id) => api.del(`/api/essay/sessions/${id}`),
  getMessages: (id) => api.get(`/api/essay/sessions/${id}/messages`),
  uploadImage: (file) => {
    const fd = new FormData();
    fd.append('image', file);
    return fetch('/api/upload/image', { method: 'POST', body: fd }).then(r => r.json());
  },
  // 自由对话（多轮）
  continue: (body) => api.post('/api/essay/continue', body),
};

// ── 提示词模板渲染 ──────────────────────────────────────────────────────

// 渲染模板：替换 ${变量名} 占位符
function renderPromptTemplate(tpl, vars) {
  if (!tpl) return '';
  return String(tpl).replace(/\$\{([^}]+)\}/g, (_, name) => {
    const v = vars[name.trim()];
    if (v === undefined || v === null) return '';
    return Array.isArray(v) ? v.join('\n') : String(v);
  });
}

// 根据 mode 和输入内容，构建最终发送给 LLM 的消息内容
function buildEssayContent(mode, userText, hasImage) {
  // 从配置加载的模板 key 映射
  const modeToKey = { analyze: 'essayAnalyze', essay: 'essayModelEssay', polish: 'essayPolish' };
  const promptKey = modeToKey[mode];
  if (!promptKey) return userText || '';

  // 获取模板（优先用用户自定义，否则用默认）
  const tpl = essayPrompts[promptKey];
  if (!tpl) return userText || '';

  return renderPromptTemplate(tpl, {
    hasImage: hasImage ? 'true' : 'false',
    hasText: userText ? 'true' : 'false',
    userText: userText || '',
  });
}

// ── Init ──────────────────────────────────────────────────────────────────

async function init() {
  await Promise.all([loadSessions(), loadEssayPrompts()]);
  bindInputArea();
  bindPromptButtons();
  loadTranslateEngines();
  bindSelectionPopup();
  bindWordPopup();
  loadTopicSelector();
}

async function loadEssayPrompts() {
  try {
    const r = await api.get('/api/config/prompts');
    const prompts = r.prompts || {};
    // 只取作文辅助相关的 3 个提示词
    essayPrompts.essayAnalyze = prompts.essayAnalyze?.current || prompts.essayAnalyze?.default || '';
    essayPrompts.essayModelEssay = prompts.essayModelEssay?.current || prompts.essayModelEssay?.default || '';
    essayPrompts.essayPolish = prompts.essayPolish?.current || prompts.essayPolish?.default || '';
  } catch {
    // 加载失败不影响基本功能
  }
}

// ── Session management ───────────────────────────────────────────────────

async function loadSessions() {
  const data = await essayApi.getSessions();
  sessions = data.sessions || [];
  renderSessionList();
}

function renderSessionList() {
  const el = document.getElementById('session-list');
  if (!sessions.length) {
    el.innerHTML = '<div class="text-slate-400 text-xs">暂无会话</div>';
    return;
  }
  el.innerHTML = sessions.map(s => `
    <div class="session-item flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg cursor-pointer ${s.id === activeSessionId ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-200' : 'hover:bg-slate-100 dark:hover:bg-slate-700'}">
      <span class="truncate flex-1 text-xs" data-id="${s.id}">${escapeHtml(s.title || '新会话')}</span>
      <button class="del-session text-slate-400 hover:text-red-500 text-xs leading-none shrink-0" data-id="${s.id}" title="删除">×</button>
    </div>
  `).join('');

  el.querySelectorAll('.session-item > span').forEach(b => {
    b.addEventListener('click', () => selectSession(b.dataset.id));
  });
  el.querySelectorAll('.del-session').forEach(b => {
    b.addEventListener('click', e => {
      e.stopPropagation();
      deleteSession(b.dataset.id);
    });
  });
}

async function selectSession(id) {
  activeSessionId = id;
  renderSessionList();
  const data = await essayApi.getMessages(id);
  currentMessages = data.messages || [];
  renderMessages();
}

async function deleteSession(id) {
  if (!confirm('删除此会话？')) return;
  await essayApi.deleteSession(id);
  if (activeSessionId === id) {
    activeSessionId = null;
    currentMessages = [];
    clearInputArea();
    renderMessages();
  }
  await loadSessions();
}

async function ensureSession() {
  if (!activeSessionId) {
    const data = await essayApi.createSession();
    activeSessionId = data.id;
    currentMessages = [];
    await loadSessions();
  }
  return activeSessionId;
}

// ── Message rendering (Chat style) ───────────────────────────────────────

function parseThinkContent(text) {
  if (!text) return { think: '', content: '' };
  const match = text.match(/<think>([\s\S]*?)<\/think>/i);
  return {
    think: match ? match[1].trim() : '',
    content: text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim(),
  };
}

function stripThinkContent(text) {
  if (!text) return '';
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

function renderMessages() {
  const container = document.getElementById('messages-container');
  if (!currentMessages.length) {
    container.innerHTML = '<div class="text-slate-400 text-xs text-center py-8">输入题目或范文，AI 将为你分析。</div>';
    return;
  }
  container.innerHTML = currentMessages.map(m => {
    const { think, content } = parseThinkContent(m.content);
    const thinkHtml = think
      ? `<details class="think-block mt-1 border border-slate-200 dark:border-slate-600 rounded p-1.5">
           <summary class="cursor-pointer text-xs text-slate-400 hover:text-slate-600">🤔 AI 思考过程</summary>
           <pre class="think-content text-xs text-slate-500 dark:text-slate-400 whitespace-pre-wrap mt-1 overflow-auto max-h-48">${escapeHtml(think)}</pre>
         </details>`
      : '';
    const imgHtml = m.imageUrl
      ? `<img class="msg-image mt-2 max-h-48 max-w-full object-contain rounded border border-slate-200 dark:border-slate-600 cursor-pointer hover:opacity-80 transition" src="${m.imageUrl}" onclick="openLightbox(this.src)" />`
      : '';
    return `
    <div class="msg msg-${m.role} flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}">
      <div class="max-w-[80%] rounded-xl px-4 py-3 text-sm ${m.role === 'user' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-700/60'}">
        <div class="text-xs opacity-60 mb-1">${m.role === 'user' ? '我' : 'AI'}</div>
        ${imgHtml}
        <div class="whitespace-pre-wrap content-area">${renderLLM(content)}</div>
        ${thinkHtml}
      </div>
    </div>
  `}).join('');
  container.scrollTop = container.scrollHeight;
}

// ── Input helpers ─────────────────────────────────────────────────────────

function getInputText() {
  return (document.getElementById('input-editor').textContent || '').trim();
}

function clearInputArea() {
  document.getElementById('input-editor').textContent = '';
  pendingImageUrl = null;
  document.getElementById('input-image-preview').classList.add('hidden');
  document.getElementById('input-image-status').textContent = '';
  document.getElementById('input-image-file').value = '';
}

// ── Input area events ────────────────────────────────────────────────────

function bindInputArea() {
  // Clear all sessions
  document.getElementById('clear-all-sessions')?.addEventListener('click', async () => {
    if (!confirm('确定清空所有会话？此操作不可撤销。')) return;
    await api.del('/api/essay/sessions/clear-all');
    sessions = [];
    activeSessionId = null;
    currentMessages = [];
    renderSessionList();
    renderMessages();
  });

  // New session
  document.getElementById('new-session').addEventListener('click', async () => {
    await essayApi.createSession();
    activeSessionId = null;
    currentMessages = [];
    clearInputArea();
    renderMessages();
    await loadSessions();
  });

  // Image upload
  document.getElementById('input-image-file').addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    await uploadPendingImage(file);
  });

  // Remove image
  document.getElementById('input-image-remove').addEventListener('click', () => {
    pendingImageUrl = null;
    document.getElementById('input-image-preview').classList.add('hidden');
    document.getElementById('input-image-status').textContent = '';
  });

  // Paste events (catch image pastes)
  document.getElementById('input-editor').addEventListener('paste', handleInputPaste);

  // Send button — send as free-form text
  document.getElementById('btn-send').addEventListener('click', () => submitMessage('text'));

  // Enter to send (without shift)
  document.getElementById('input-editor').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitMessage('text');
    }
  });
}

function bindPromptButtons() {
  document.querySelectorAll('.prompt-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const prompt = btn.dataset.prompt;
      const mode = btn.dataset.mode;
      submitMessage(mode, prompt);
    });
  });
}

async function uploadPendingImage(file) {
  const statusEl = document.getElementById('input-image-status');
  const previewEl = document.getElementById('input-image-preview');
  const thumbEl = document.getElementById('input-image-thumb');
  statusEl.textContent = '上传中…';
  try {
    const r = await essayApi.uploadImage(file);
    if (r.error) throw new Error(r.error);
    pendingImageUrl = r.url;
    thumbEl.src = r.path || r.url;
    previewEl.classList.remove('hidden');
    previewEl.classList.add('flex');
    statusEl.textContent = '已上传';
    // 点击缩略图可预览大图
    thumbEl.onclick = () => openLightbox(thumbEl.src);
  } catch (e) {
    statusEl.textContent = '上传失败';
  }
}

async function handleInputPaste(e) {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      e.preventDefault();
      const file = item.getAsFile();
      if (file) await uploadPendingImage(file);
      return;
    }
  }
  // text paste — default behavior
}

// ── Submit handlers ──────────────────────────────────────────────────────

async function submitMessage(mode, promptText) {
  const text = getInputText();
  const sid = await ensureSession();
  const hasImage = Boolean(pendingImageUrl);
  const hasText = Boolean(text);

  // 验证
  if (!hasImage && !hasText) {
    alert('输入不能为空，请输入文字或上传图片。');
    return;
  }

  // API 发送内容：提示词模式下为渲染后的完整结构化模板
  const apiContent = mode === 'text'
    ? (hasText ? text : '请解析这张图片')
    : buildEssayContent(mode, text, hasImage);

  // 气泡显示内容：提示词模式下为原始输入，发送按钮模式下为输入内容
  const bubbleContent = mode === 'text'
    ? (hasText ? text : '请解析这张图片')
    : (text || '');

  // 保存当前图片 URL 并清除输入区
  const imageUrl = hasImage ? pendingImageUrl : undefined;
  clearInputArea();

  // 即刻显示用户气泡（只显示原始输入）
  const userMsg = { id: makeId(), role: 'user', content: bubbleContent, imageUrl };
  currentMessages.push(userMsg);
  renderMessages();

  // 发送请求
  showLoading(true);
  try {
    await callAPI(sid, 'continue', { content: apiContent, imageUrl, pendingMsgId: userMsg.id });
    await loadSessions();
  } catch (e) {
    console.error('API error:', e);
    alert('错误：' + e.message);
  } finally {
    showLoading(false);
  }
}

// Low-level: send a request, append both user & assistant messages on success
async function callAPI(sid, method, args) {
  const body = { sessionId: sid, history: buildHistory(), ...args };
  let r;

  if (method === 'continue') {
    r = await essayApi.continue(body);
  } else {
    return;
  }

  if (r.error) throw new Error(r.error);
  currentMessages = r.messages || currentMessages;
  renderMessages();
}

function buildHistory() {
  return currentMessages.map(m => ({
    id: m.id,
    role: m.role,
    content: m.content,
    imageUrl: m.imageUrl || undefined,
  }));
}

function showLoading(on) {
  const container = document.getElementById('messages-container');
  if (on) {
    container.innerHTML += '<div id="loading-msg" class="flex justify-start"><div class="bg-slate-100 dark:bg-slate-700/60 rounded-xl px-4 py-3 text-sm text-slate-400">思考中…</div></div>';
    container.scrollTop = container.scrollHeight;
    document.getElementById('btn-send').disabled = true;
  } else {
    const el = document.getElementById('loading-msg');
    if (el) el.remove();
    document.getElementById('btn-send').disabled = false;
  }
}

// ── Selection popup (manual confirm) ─────────────────────────────────────

function bindSelectionPopup() {
  const popup = document.getElementById('selection-popup');
  let currentSelection = '';

  document.addEventListener('mouseup', e => {
    // Don't trigger if clicking inside popup
    if (popup.contains(e.target)) return;

    const sel = window.getSelection();
    const text = sel ? sel.toString().trim() : '';
    if (!text || text.length <= 2) {
      popup.classList.add('hidden');
      return;
    }

    // Only show if click was inside the messages area
    const msgArea = document.getElementById('messages-container');
    if (!msgArea.contains(sel.anchorNode)) {
      popup.classList.add('hidden');
      return;
    }

    currentSelection = text;
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();

    popup.classList.remove('hidden');
    popup.style.left = Math.min(rect.left, window.innerWidth - 220) + 'px';
    popup.style.top = (rect.bottom + window.scrollY + 6) + 'px';

    document.getElementById('popup-selected').textContent = currentSelection.slice(0, 60);
    document.getElementById('popup-result').classList.add('hidden');
    document.getElementById('popup-result').innerHTML = '';

    document.getElementById('popup-translate').classList.remove('hidden');
    document.getElementById('popup-analyze').classList.remove('hidden');
  });

  // Hide on scroll or mousedown
  document.addEventListener('mousedown', e => {
    if (!popup.contains(e.target)) popup.classList.add('hidden');
  });
  document.addEventListener('scroll', () => popup.classList.add('hidden'), true);

  // Translate button
  document.getElementById('popup-translate').addEventListener('click', async () => {
    if (!currentSelection) return;
    const resultEl = document.getElementById('popup-result');
    resultEl.classList.remove('hidden');
    resultEl.innerHTML = '<span class="text-slate-400">翻译中…</span>';
    try {
      const engine = document.getElementById('popup-translate-engine').value;
      const url = '/api/dict/translate?text=' + encodeURIComponent(currentSelection) +
        (engine ? '&engine=' + encodeURIComponent(engine) : '');
      const r = await api.get(url);
      if (r.error) { resultEl.innerHTML = '翻译失败：' + escapeHtml(r.error); return; }
      const target = r.target || r.translatedText || '(空)';
      const via = r.engine || '自动';
      resultEl.innerHTML = `<div class="text-sm leading-relaxed">${escapeHtml(target)}</div><div class="mt-1 text-xs text-slate-400">via ${escapeHtml(via)}</div>`;
    } catch (e) {
      resultEl.innerHTML = '翻译失败：' + escapeHtml(e.message);
    }
  });

  // Analyze button
  document.getElementById('popup-analyze').addEventListener('click', async () => {
    if (!currentSelection) return;
    const resultEl = document.getElementById('popup-result');
    resultEl.classList.remove('hidden');
    resultEl.innerHTML = '<span class="text-slate-400">解析中…</span>';
    try {
      const r = await api.post('/api/llm/analyze-sentence', { sentence: currentSelection });
      resultEl.innerHTML = renderLLM(stripThinkContent(r.result || '无结果'));
    } catch (e) {
      resultEl.innerHTML = '解析失败：' + escapeHtml(e.message);
    }
  });
}

// ── Word popup (划词翻译，在消息区外的 contenteditable 划词) ─────────────────

function bindWordPopup() {
  document.addEventListener('mousedown', e => {
    if (e.target.closest('#word-popup') || e.target.closest('#selection-popup')) return;
    hideWordPopup();
  });
}

function hideWordPopup() {
  document.getElementById('word-popup').style.display = 'none';
}

// ── Image lightbox ──────────────────────────────────────────────────────

function openLightbox(src) {
  const lb = document.getElementById('image-lightbox');
  const img = document.getElementById('lightbox-img');
  img.src = src;
  lb.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeLightbox() {
  const lb = document.getElementById('image-lightbox');
  lb.classList.add('hidden');
  document.body.style.overflow = '';
}

// ESC 关闭 lightbox
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeLightbox();
});

// ── Highlighting (shared) ────────────────────────────────────────────────

function highlightPlainText(escaped) {
  if (!escaped) return '';
  return escaped
    .replace(/^(\s*)([1-9][0-9]*[\.、]|[(（][1-9][0-9]*[)）])\s*/gm, '$1<span class="llm-num">$2</span> ')
    .replace(/(【[^】]+】)/g, '<span class="llm-tag">$1</span>')
    .replace(/(参考答案|句子主干|从句与修饰|关键语法点|难词释义|解题思路|干扰项分析|题型判断|文章主旨|段落结构|核心词汇|长难句提示|正确项依据|高分常用句式|高级词汇与短语|写作思路梳理|亮点词汇|亮点句式|总体评价|文章结构分析|全文中文翻译|识别出的题目|题目类型判断|高分词汇|写作思路)/g,
             '<span class="llm-kw">$1</span>')
    .replace(/\*\*([^*\n]{1,40})\*\*/g, '<span class="llm-em">$1</span>')
    .replace(/(^|[^*])\*([^*\n]{1,40})\*/g, '$1<span class="llm-em">$2</span>');
}

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 加载作文题目选择器
async function loadTopicSelector() {
  const content = document.getElementById('topic-selector-content');
  const toggle = document.getElementById('toggle-topic-selector');
  if (!content) return;

  // 作文题目列表（根据uploads文件夹中的文件）
  const topics = [
    { year: 1998, label: '1998', img: '/uploads/1998-d.png' },
    { year: 1999, label: '1999', img: '/uploads/1999-d.png' },
    { year: 2000, label: '2000', img: '/uploads/2000-d.png' },
    { year: 2001, label: '2001', img: '/uploads/2001-d.png' },
    { year: 2002, label: '2002', img: '/uploads/2002-d.png' },
    { year: 2003, label: '2003', img: '/uploads/2003-d.png' },
    { year: 2004, label: '2004', img: '/uploads/2004-d.png' },
    { year: 2005, label: '2005-1', img: '/uploads/2005-d-1.png' },
    { year: 2005, label: '2005-2', img: '/uploads/2005-d-2.png' },
    { year: 2006, label: '2006-1', img: '/uploads/2006-d-1.png' },
    { year: 2006, label: '2006-2', img: '/uploads/2006-d-2.png' },
    { year: 2007, label: '2007-1', img: '/uploads/2007-d-1.png' },
    { year: 2007, label: '2007-2', img: '/uploads/2007-d-2.png' },
    { year: 2008, label: '2008-1', img: '/uploads/2008-d-1.png' },
    { year: 2008, label: '2008-2', img: '/uploads/2008-d-2.png' },
    { year: 2009, label: '2009-1', img: '/uploads/2009-d-1.png' },
    { year: 2009, label: '2009-2', img: '/uploads/2009-d-2.png' },
    { year: 2010, label: '2010-1', img: '/uploads/2010-D-1.png' },
    { year: 2010, label: '2010-2', img: '/uploads/2010-D-2.png' },
    { year: 2011, label: '2011-1', img: '/uploads/2011-D-1.png' },
    { year: 2011, label: '2011-2', img: '/uploads/2011-D-2.png' },
    { year: 2012, label: '2012-1', img: '/uploads/2012-D-1.png' },
    { year: 2012, label: '2012-2', img: '/uploads/2012-D-2.png' },
    { year: 2013, label: '2013-1', img: '/uploads/2013-D-1.png' },
    { year: 2013, label: '2013-2', img: '/uploads/2013-D-2.png' },
    { year: 2014, label: '2014-1', img: '/uploads/2014-D-1.png' },
    { year: 2014, label: '2014-2', img: '/uploads/2014-D-2.png' },
    { year: 2015, label: '2015-1', img: '/uploads/2015-D-1.png' },
    { year: 2015, label: '2015-2', img: '/uploads/2015-D-2.png' },
    { year: 2016, label: '2016-1', img: '/uploads/2016-D-1.png' },
    { year: 2016, label: '2016-2', img: '/uploads/2016-D-2.png' },
    { year: 2017, label: '2017-1', img: '/uploads/2017-D-1.png' },
    { year: 2017, label: '2017-2', img: '/uploads/2017-D-2.png' },
    { year: 2018, label: '2018-1', img: '/uploads/2018-D-1.png' },
    { year: 2018, label: '2018-2', img: '/uploads/2018-D-2.png' },
    { year: 2019, label: '2019-1', img: '/uploads/2019-D-1.png' },
    { year: 2019, label: '2019-2', img: '/uploads/2019-D-2.png' },
    { year: 2020, label: '2020-1', img: '/uploads/2020-D-1.png' },
    { year: 2020, label: '2020-2', img: '/uploads/2020-D-2.png' },
    { year: 2021, label: '2021-1', img: '/uploads/2021-D-1.png' },
    { year: 2021, label: '2021-2', img: '/uploads/2021-D-2.png' },
    { year: 2022, label: '2022-1', img: '/uploads/2022-D-1.png' },
    { year: 2022, label: '2022-2', img: '/uploads/2022-D-2.png' },
    { year: 2023, label: '2023-1', img: '/uploads/2023-D-1.png' },
    { year: 2023, label: '2023-2', img: '/uploads/2023-D-2.png' },
    { year: 2024, label: '2024-1', img: '/uploads/2024-D-1.png' },
    { year: 2025, label: '2025-1', img: '/uploads/2025-D-1.png' },
    { year: 2025, label: '2025-2', img: '/uploads/2025-D-2.png' },
    { year: 2026, label: '2026-1', img: '/uploads/2026-D-1.png' },
    { year: 2026, label: '2026-2', img: '/uploads/2026-D-2.png' },
  ];

  content.innerHTML = topics.map(t =>
    `<button class="essay-topic-btn px-2 py-1 rounded border border-slate-200 dark:border-slate-600 text-xs hover:bg-slate-100 dark:hover:bg-slate-700 transition" data-img="${t.img}" title="${t.label}">${t.label}</button>`
  ).join('');

  // 绑定点击事件：显示图片到消息区并聚焦输入框
  content.querySelectorAll('.essay-topic-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const imgUrl = btn.dataset.img;
      const label = btn.textContent;
      // 创建用户消息显示图片
      const userMsg = { id: makeId(), role: 'user', content: `【${label}】`, imageUrl: imgUrl };
      currentMessages.push(userMsg);
      renderMessages();
      // 聚焦输入框，等待用户输入并发送
      document.getElementById('input-editor').focus();
    });
  });

  // 收起/展开（带提示）
  toggle?.addEventListener('click', () => {
    const hidden = content.classList.toggle('hidden');
    toggle.textContent = hidden ? '展开 ▼' : '收起 ▲';
    // 展开/收起提示区域
    const tipEl = document.getElementById('topic-tip');
    if (tipEl) tipEl.classList.toggle('hidden', hidden);
  });
}

// 加载翻译引擎列表到下拉选择器
async function loadTranslateEngines() {
  try {
    const r = await api.get('/api/dict/engines');
    const sel = document.getElementById('popup-translate-engine');
    if (!r.engines) return;
    r.engines.forEach(e => {
      const opt = document.createElement('option');
      opt.value = e;
      opt.textContent = e;
      sel.appendChild(opt);
    });
    // 恢复上次选择的引擎
    const lastEngine = loadLastEngine();
    if (lastEngine) sel.value = lastEngine;
    // 监听选择变化并保存
    sel.addEventListener('change', () => saveLastEngine(sel.value));
  } catch {
    // 引擎列表加载失败不影响主功能
  }
}

// ── contenteditable placeholder ─────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  const editor = document.getElementById('input-editor');

  function applyPlaceholder() {
    if (!editor.textContent.trim()) {
      editor.style.color = '#94a3b8';
    } else {
      editor.style.color = '';
    }
  }

  applyPlaceholder();
  editor.addEventListener('focus', () => { editor.style.color = ''; });
  editor.addEventListener('blur', applyPlaceholder);
  editor.addEventListener('input', applyPlaceholder);

  init();
});
