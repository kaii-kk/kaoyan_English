import { Router } from 'express';
import { getConfigStatus, saveConfig, hasLLM, hasMsDict, config, switchProvider, deleteProvider, savePrompts, getCustomPrompts } from '../config.js';
import { LLM_PRESETS } from '../llm/presets.js';
import { PROMPTS, PROMPT_PLACEHOLDERS, getDefaultPromptText } from '../llm/prompts.js';

const router = Router();

router.get('/', (req, res) => {
  res.json({ ...getConfigStatus(), llmEnabled: hasLLM(), dictEnabled: hasMsDict() });
});

router.get('/llm-presets', (req, res) => {
  res.json({ presets: LLM_PRESETS });
});

router.post('/switch', (req, res) => {
  const { id } = req.body || {};
  try {
    res.json({ ok: true, ...switchProvider(id) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.delete('/provider/:id', (req, res) => {
  try {
    res.json({ ok: true, ...deleteProvider(req.params.id) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.post('/', (req, res) => {
  const { llm, msTranslator } = req.body || {};
  try {
    const status = saveConfig({ llm, msTranslator });
    res.json({ ok: true, ...status });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 测试 LLM 连通性（发一句简短请求）
router.post('/test-llm', async (req, res) => {
  const { config, hasLLM } = await import('../config.js');
  if (!hasLLM()) return res.status(400).json({ error: '未配置 LLM_API_KEY' });
  try {
    const url = `${config.llm.baseUrl}/chat/completions`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.llm.apiKey}` },
      body: JSON.stringify({
        model: config.llm.model,
        messages: [{ role: 'user', content: '请回复"OK"' }],
        max_tokens: 10,
      }),
    });
    if (!r.ok) {
      const t = await r.text().catch(() => '');
      return res.status(400).json({ error: `HTTP ${r.status}: ${t.slice(0, 200)}` });
    }
    const data = await r.json();
    const reply = data.choices?.[0]?.message?.content || '';
    res.json({ ok: true, reply });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ===== 提示词模板管理 =====

// GET /api/config/prompts
// 返回每个提示词的 default（带示例 context 渲染）+ current（用户已保存的覆盖）+ placeholders 文档
router.get('/prompts', (req, res) => {
  const overrides = getCustomPrompts();
  const samples = {
    analyzeQuestion: { paperTitle: '(示例年份)', passage: '(示例原文)', stem: '(示例题干)', options: ['A', 'B', 'C', 'D'], answer: 'A' },
    analyzePassage:  { paperTitle: '(示例年份)', passage: '(示例原文)' },
    analyzeSentence: { sentence: '(示例句子)', passage: '(示例上下文)' },
    decomposeEssay: { topic: '(示例作文题目)' },
    generateEssay:   { topic: '(示例作文题目)', requirements: '(可选写作要求)' },
    analyzeEssay:    { essay: '(示例范文全文)' },
  };
  const out = {};
  for (const name of Object.keys(PROMPTS)) {
    out[name] = {
      default: getDefaultPromptText(name, samples[name]),
      current: overrides[name] || '',
      placeholders: PROMPT_PLACEHOLDERS[name] || [],
    };
  }
  res.json({ prompts: out });
});

// POST /api/config/prompts
// body: { prompts: { analyzeQuestion?: string, analyzePassage?: string, analyzeSentence?: string } }
// 字符串 trim 后为空的视为"恢复默认"
router.post('/prompts', (req, res) => {
  const body = req.body?.prompts || {};
  const allowed = new Set(['analyzeQuestion', 'analyzePassage', 'analyzeSentence', 'decomposeEssay', 'generateEssay', 'analyzeEssay', 'extractTopicFromImage', 'extractEssayFromImage', 'essayAnalyze', 'essayModelEssay', 'essayPolish']);
  const next = {};
  for (const [k, v] of Object.entries(body)) {
    if (!allowed.has(k) || typeof v !== 'string') continue;
    next[k] = v.trim() ? v : '';
  }
  savePrompts(next);
  res.json({ ok: true, prompts: next });
});

export default router;
