import { Router } from 'express';
import { chat } from '../llm/provider.js';
import { buildPrompt } from '../llm/prompts.js';
import { getCustomPrompts } from '../config.js';
import { getPaper } from './papers.js';

const router = Router();

// 内存存储，服务重启后自动清空
const history = [];  // { id, type, title, input, output, timestamp }
const counters = { question: {}, passage: {}, sentence: {} };

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function makeTitle(type, paperTitle, sectionLabel, extra) {
  const key = `${paperTitle}-${sectionLabel}`;
  if (type === 'question') {
    return `${paperTitle}，${sectionLabel}，${extra}`;
  }
  if (type === 'passage') {
    return `${paperTitle}，${sectionLabel}，解析本篇`;
  }
  if (type === 'sentence') {
    counters.sentence[key] = (counters.sentence[key] || 0) + 1;
    return `${paperTitle}，${sectionLabel}，长难句解析${counters.sentence[key]}`;
  }
  if (type === 'translate') {
    counters.translate = (counters.translate || 0) + 1;
    return `${paperTitle}，${sectionLabel}，翻译${counters.translate}`;
  }
  return `${paperTitle}，${sectionLabel}`;
}

// GET /api/llm/history
router.get('/history', (req, res) => {
  res.json({ items: history });
});

router.post('/analyze-question', async (req, res) => {
  const { paperId, sectionIndex, questionIndex, passage: clientPassage, subtextIndex } = req.body || {};
  const paper = getPaper(paperId);
  if (!paper) return res.status(404).json({ error: 'paper not found' });
  const section = paper.sections?.[sectionIndex];
  if (!section) return res.status(404).json({ error: 'section not found' });

  // For reading sections with subtexts, questionIndex is local within the subtext
  let q;
  let sectionLabel = '';
  if (section.subtexts?.length) {
    const idx = subtextIndex ?? 0;
    q = section.subtexts[idx]?.questions?.[questionIndex];
    sectionLabel = section.subtexts[idx]?.title || `阅读${idx + 1}`;
  } else {
    q = section.questions?.[questionIndex];
    sectionLabel = section.title || '';
  }
  if (!q) return res.status(404).json({ error: 'question not found' });

  const prompt = buildPrompt('analyzeQuestion', {
    paperTitle: paper.title,
    passage: clientPassage || section?.passage || '',
    stem: q.stem,
    options: q.options,
    answer: q.answer,
  }, getCustomPrompts());

  try {
    const result = await chat([{ role: 'user', content: prompt }]);
    // 标题使用本篇相对题号 + 试卷绝对题号（如：text1_1, 题23；完型1, 题1）
    const localIdx = questionIndex + 1;
    const absNum = q.num != null ? q.num : localIdx;
    const subLabel = section.subtexts?.length
      ? `${sectionLabel.replace(/\s*Text\s*/i, '').replace(/[^0-9]/g, '') || (subtextIndex + 1)}_${localIdx}`
      : `${sectionLabel}_${localIdx}`;
    const title = makeTitle('question', paper.title, sectionLabel, `${subLabel}，题${absNum}`);
    history.push({ id: makeId(), type: 'question', title, input: { stem: q.stem, options: q.options }, output: result, timestamp: Date.now() });
    res.json({ result, title });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/analyze-passage', async (req, res) => {
  const { paperId, sectionIndex, passage: clientPassage } = req.body || {};
  const paper = getPaper(paperId);
  const section = paper?.sections?.[sectionIndex];
  const passage = clientPassage || section?.passage;
  if (!passage) return res.status(404).json({ error: 'passage not found (可在阅读页粘贴原文)' });

  const sectionLabel = section?.title || '';
  try {
    const result = await chat([{ role: 'user', content: buildPrompt('analyzePassage', { paperTitle: paper?.title, passage }, getCustomPrompts()) }]);
    const title = makeTitle('passage', paper?.title || '', sectionLabel, null);
    history.push({ id: makeId(), type: 'passage', title, input: { passage }, output: result, timestamp: Date.now() });
    res.json({ result, title });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/analyze-sentence', async (req, res) => {
  const { paperId, sectionIndex, subtextIndex, sentence, passage } = req.body || {};
  if (!sentence) return res.status(400).json({ error: 'sentence required' });

  const paper = paperId ? getPaper(paperId) : null;
  const section = paper?.sections?.[sectionIndex];
  let sectionLabel = section?.title || '';
  if (section?.subtexts?.length) {
    sectionLabel = section.subtexts[subtextIndex ?? 0]?.title || section.subtexts[0]?.title || sectionLabel;
  }

  try {
    const result = await chat([{ role: 'user', content: buildPrompt('analyzeSentence', { sentence, passage }, getCustomPrompts()) }]);
    let title = null;
    if (paper) {
      title = makeTitle('sentence', paper.title, sectionLabel, null);
      history.push({ id: makeId(), type: 'sentence', title, input: { sentence, passage }, output: result, timestamp: Date.now() });
    }
    res.json({ result, title });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 翻译：使用独立提示词，返回结构化翻译结果
router.post('/translate', async (req, res) => {
  const { paperId, sectionIndex, subtextIndex, text, context } = req.body || {};
  if (!text) return res.status(400).json({ error: 'text required' });

  const paper = paperId ? getPaper(paperId) : null;
  const section = paper?.sections?.[sectionIndex];
  let sectionLabel = section?.title || '';
  if (section?.subtexts?.length) {
    sectionLabel = section.subtexts[subtextIndex ?? 0]?.title || section.subtexts[0]?.title || sectionLabel;
  }

  try {
    const result = await chat([{ role: 'user', content: buildPrompt('translateText', { text, context: context || '' }, getCustomPrompts()) }]);
    let title = null;
    if (paper) {
      const key = `${paper.title}-${sectionLabel}-translate`;
      counters[key] = (counters[key] || 0) + 1;
      title = `${paper.title}，${sectionLabel}，翻译${counters[key]}`;
      history.push({ id: makeId(), type: 'translate', title, input: { text, context }, output: result, timestamp: Date.now() });
    }
    res.json({ result, title });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 翻译题解析：针对 translation section 的单个题目
router.post('/analyze-translation', async (req, res) => {
  const { paperId, sectionIndex, questionIndex, passage: clientPassage } = req.body || {};
  const paper = paperId ? getPaper(paperId) : null;
  if (!paper) return res.status(404).json({ error: 'paper not found' });

  const section = paper.sections?.[sectionIndex];
  if (!section) return res.status(404).json({ error: 'section not found' });

  let q = null;
  if (section.kind === 'translation' && section.questions?.length) {
    q = section.questions[questionIndex] || null;
  }
  if (!q || !q.stem) return res.status(404).json({ error: 'translation question not found' });

  const sentence = q.stem;
  const passage = clientPassage || section.passage || '';
  const sectionLabel = section.title || '翻译';

  try {
    const result = await chat([{ role: 'user', content: buildPrompt('analyzeTranslation', {
      paperTitle: paper.title,
      passage,
      sentence,
      num: q.num,
    }, getCustomPrompts()) }]);
    const key = `${paper.title}-${sectionLabel}-translation-q`;
    counters[key] = (counters[key] || 0) + 1;
    const title = `${paper.title}，${sectionLabel}，翻译题${q.num || (questionIndex + 1)}`;
    history.push({ id: makeId(), type: 'translation-question', title, input: { sentence, passage, num: q.num }, output: result, timestamp: Date.now() });
    res.json({ result, title });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
