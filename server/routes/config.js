import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getConfigStatus, saveConfig, hasLLM, hasMsDict, config, switchProvider, deleteProvider, switchTranslateLLM, deleteTranslateLLM, savePrompts, getCustomPrompts, activateProvider, deactivateProvider, setLLMProviderEnabled, llmProviders } from '../config.js';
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
  const { llm, msTranslator, translateApis, translateLLMs, providers, llmProviders: llmProvidersBody, proxy } = req.body || {};
  try {
    const status = saveConfig({ llm, msTranslator, translateApis, translateLLMs, providers, llmProviders: llmProvidersBody, proxy });
    res.json({ ok: true, ...status });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── New Provider Activate/Deactivate Endpoints ──

router.post('/provider/:id/activate', (req, res) => {
  try {
    const status = activateProvider(req.params.id);
    res.json({ ok: true, ...status });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.post('/provider/:id/deactivate', (req, res) => {
  try {
    const status = deactivateProvider(req.params.id);
    res.json({ ok: true, ...status });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ── LLM Provider Enable/Disable ──

router.post('/llm-provider/:id/enabled', (req, res) => {
  const { enabled } = req.body || {};
  try {
    const status = setLLMProviderEnabled(req.params.id, !!enabled);
    res.json({ ok: true, ...status });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ── Legacy endpoints (kept for backward compat) ──

router.post('/switch-translate-llm', (req, res) => {
  const { id } = req.body || {};
  try {
    res.json({ ok: true, ...switchTranslateLLM(id) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.delete('/translate-llm/:id', (req, res) => {
  try {
    const before = llmProviders.length;
    const result = deleteTranslateLLM(req.params.id);
    const deleted = before - llmProviders.length;
    res.json({ ok: true, deleted, ...result });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// POST-based delete for better reliability
router.post('/translate-llm/delete', (req, res) => {
  const { id } = req.body || {};
  if (!id) return res.status(400).json({ error: 'id required' });
  try {
    const before = llmProviders.length;
    const result = deleteTranslateLLM(id);
    const deleted = before - llmProviders.length;
    res.json({ ok: true, deleted, ...result });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// 设置单个句子翻译引擎启用/禁用状态 (delegates to activateProvider/deactivateProvider)
router.post('/set-engine-enabled', (req, res) => {
  const { id, enabled } = req.body || {};
  if (!id) return res.status(400).json({ error: 'id required' });
  try {
    const status = enabled ? activateProvider(id) : deactivateProvider(id);
    res.json({ ok: true, enabled: !!enabled, id, ...status });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// 测试 LLM 翻译连通性
router.post('/test-translate-llm', async (req, res) => {
  if (!llmProviders?.length) return res.status(400).json({ error: '未配置 LLM 翻译' });
  const { id } = req.body || {};
  const p = llmProviders.find(x => x.id === id);
  if (!p) return res.status(400).json({ error: 'provider not found' });
  try {
    const baseUrl = p.endpoint.replace(/\/$/, '');
    // 检测是否为 Ollama：endpoint 包含 localhost:11434 或 provider 为 ollama
    const isOllama = p.provider === 'ollama' || baseUrl.includes('localhost:11434');
    let url, body, headers;

    if (isOllama) {
      url = `${baseUrl}/api/chat`;
      body = { model: p.model || 'llama3.2', messages: [{ role: 'user', content: '请回复"OK"' }], stream: false };
      headers = { 'Content-Type': 'application/json' };
    } else {
      url = `${baseUrl}/chat/completions`;
      body = { model: p.model, messages: [{ role: 'user', content: '请回复"OK"' }], max_tokens: 10 };
      headers = { 'Content-Type': 'application/json', ...(p.apiKey ? { Authorization: `Bearer ${p.apiKey}` } : {}) };
    }

    const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    if (!r.ok) {
      const t = await r.text().catch(() => '');
      return res.status(400).json({ error: `HTTP ${r.status}: ${t.slice(0, 200)}` });
    }
    const data = await r.json();
    const reply = isOllama ? (data?.message?.content || '') : (data?.choices?.[0]?.message?.content || '');
    res.json({ ok: true, reply });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 测试 LLM 连通性
router.post('/test-llm', async (req, res) => {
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
