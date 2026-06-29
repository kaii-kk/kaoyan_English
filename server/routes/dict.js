import { Router } from 'express';
import { lookup } from '../dict/index.js';
import { translateSentence, translateWithEngine, getEngineList } from '../dict/translate.js';
import { providers, llmProviders } from '../config.js';

const router = Router();

router.get('/lookup', async (req, res) => {
  const word = req.query.word;
  if (!word) return res.status(400).json({ error: 'word required' });
  try {
    const result = await lookup(word);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 多源翻译：engine 参数指定则走指定源，否则按 fallback 链尝试
router.get('/translate', async (req, res) => {
  const text = req.query.text;
  const from = req.query.from || 'en';
  const to = req.query.to || 'zh-CN';
  const engine = req.query.engine || '';
  if (!text) return res.status(400).json({ error: 'text required' });
  try {
    const result = engine
      ? await translateWithEngine(text, engine, from, to)
      : await translateSentence(text, from, to);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 返回可用翻译引擎列表（供前端下拉填充）
router.get('/engines', (req, res) => {
  const base = getEngineList();

  // Filter from providers array
  const visible = providers
    .filter(p => p.enabled && p.configured)
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));

  const names = visible.map(e => e.name);

  // Add enabled LLM translation providers
  const activeLLMs = llmProviders
    .filter(p => p.enabled && p.configured)
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));

  for (const llm of activeLLMs) {
    names.push('[LLM] ' + llm.name);
  }

  res.json({
    engines: names,
    list: visible.map(e => ({ id: e.id, name: e.name, isKeyless: !e.needKey })),
    llmProviders: activeLLMs.map(p => ({ id: p.id, name: p.name, enabled: p.enabled })),
    activeLLMId: activeLLMs[0]?.id || '',
  });
});

export default router;
