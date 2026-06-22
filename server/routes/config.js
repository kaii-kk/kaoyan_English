import { Router } from 'express';
import { getConfigStatus, saveConfig, hasLLM, hasMsDict, config, switchProvider, deleteProvider } from '../config.js';
import { LLM_PRESETS } from '../llm/presets.js';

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

export default router;
