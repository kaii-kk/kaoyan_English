import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { chat } from '../llm/provider.js';
import { buildPrompt } from '../llm/prompts.js';
import { getCustomPrompts, config } from '../config.js';
import { getPaper } from './papers.js';
import { readJson } from '../store/jsonStore.js';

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

// 读取答案映射（用于完型填空答案填充）
function loadClozeAnswers(year) {
  try {
    const answersFile = path.join(config.dataDir, 'answers.json');
    const answers = readJson(answersFile, {});
    const yearData = answers[year];
    if (!yearData) return null;
    // Section_I_Use_of_English 格式如 {"1":"B","2":"C",...}
    const clozeAnswers = yearData['Section_I_Use_of_English'];
    if (!clozeAnswers) return null;
    return clozeAnswers;
  } catch {
    return null;
  }
}

// 构建 ABCD → 真实选项内容 的映射（完型填空解析的核心：避免 LLM 幻觉）
// 输入: paper, section → { "1": { answer: "B", word: "prone" }, "2": {...}, ... }
function buildClozeAnswerMap(paper, section) {
  if (!paper || !section) return null;

  // 提取年份
  let year = null;
  if (paper.year) year = String(paper.year);
  else if (paper.title) {
    const match = String(paper.title).match(/\d{4}/);
    if (match) year = match[0];
  }
  if (!year) return null;

  const letterAnswers = loadClozeAnswers(year);  // {"1":"B", "2":"C", ...}
  if (!letterAnswers) return null;

  // 找 cloze section 的题目
  const questions = section.questions || [];
  if (!questions.length) return null;

  const map = {};
  for (const q of questions) {
    if (!q.options || !q.answer) continue;
    const letter = String(q.answer).trim().toUpperCase();
    const idx = 'ABCD'.indexOf(letter);
    if (idx < 0) continue;
    const word = q.options[idx] || '';
    const num = q.num != null ? String(q.num) : null;
    if (num && word) {
      map[num] = { letter, word };
    }
  }
  return Object.keys(map).length ? map : null;
}

// 填充完型填空空白：如果文本包含 __数字__ 模式，用"真实单词"替换（不是字母）
function fillClozeBlanks(text, paper, section) {
  // 从 paper 提取年份
  let year = null;
  if (paper?.year) year = String(paper.year);
  else if (paper?.title) {
    const match = String(paper.title).match(/\d{4}/);
    if (match) year = match[0];
  }
  if (!year) {
    console.warn('[fillClozeBlanks] Could not extract year from paper:', { year: paper?.year, title: paper?.title });
    return { filled: text, answers: null };
  }

  const clozeMap = buildClozeAnswerMap(paper, section);
  if (!clozeMap) {
    // 回退到只用字母（无 section 时）
    const letterAnswers = loadClozeAnswers(year);
    if (!letterAnswers) {
      console.warn('[fillClozeBlanks] No cloze answers found for year:', year);
      return { filled: text, answers: null };
    }
    const answers = {};
    const filled = text.replace(/__(\d+)__/g, (match, num) => {
      const ans = letterAnswers[num];
      if (ans) {
        answers[num] = { letter: ans };
        return `[${num}=${ans}]`;
      }
      return match;
    });
    return { filled, answers };
  }

  const answers = {};
  const filled = text.replace(/__(\d+)__/g, (match, num) => {
    const info = clozeMap[num];
    if (info) {
      answers[num] = info;
      // 真实单词显示（避免 LLM 幻觉）
      return `[${num}=${info.word}(${info.letter})]`;
    }
    return match;
  });

  console.log('[fillClozeBlanks] Year:', year, 'Filled:', Object.keys(answers).length);
  return { filled, answers };
}

// GET /api/llm/history
router.get('/history', (req, res) => {
  res.json({ items: history });
});

// DELETE /api/llm/history — 清空所有 AI 解析历史
router.delete('/history', (req, res) => {
  history.length = 0;
  res.json({ ok: true });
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
  let allQuestions = [];
  if (section.subtexts?.length) {
    const idx = subtextIndex ?? 0;
    q = section.subtexts[idx]?.questions?.[questionIndex];
    sectionLabel = section.subtexts[idx]?.title || `阅读${idx + 1}`;
    // 收集本 subtext 的所有题目
    allQuestions = (section.subtexts[idx]?.questions || []).map((qq, i) => ({
      num: qq.num,
      stem: qq.stem,
      options: qq.options,
      answer: qq.answer
    }));
  } else {
    q = section.questions?.[questionIndex];
    sectionLabel = section.title || '';
    // 收集本 section 的所有题目
    allQuestions = (section.questions || []).map((qq, i) => ({
      num: qq.num,
      stem: qq.stem,
      options: qq.options,
      answer: qq.answer
    }));
  }
  if (!q) return res.status(404).json({ error: 'question not found' });

  const prompt = buildPrompt('analyzeQuestion', {
    paperTitle: paper.title,
    passage: clientPassage || section?.passage || '',
    stem: q.stem,
    options: q.options,
    answer: q.answer,
    allQuestions,
    questionIndex,
    sectionKind: section.kind || 'reading',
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
  let passage = clientPassage || section?.passage;
  if (!passage) return res.status(404).json({ error: 'passage not found (可在阅读页粘贴原文)' });

  // 对完型填空进行答案填充
  const { filled, answers } = fillClozeBlanks(passage, paper, section);
  passage = filled;

  const sectionLabel = section?.title || '';

  // 收集所有题目
  let allQuestions = [];
  if (section?.subtexts?.length) {
    for (const sub of section.subtexts) {
      allQuestions = allQuestions.concat((sub.questions || []).map(q => ({
        num: q.num,
        stem: q.stem,
        options: q.options,
        answer: q.answer
      })));
    }
  } else if (section?.questions) {
    allQuestions = section.questions.map(q => ({
      num: q.num,
      stem: q.stem,
      options: q.options,
      answer: q.answer
    }));
  }

  try {
    const result = await chat([{ role: 'user', content: buildPrompt('analyzePassage', {
      paperTitle: paper?.title,
      passage,
      allQuestions,
      sectionKind: section?.kind || 'reading',
    }, getCustomPrompts()) }]);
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

  // 对完型填空进行答案填充
  let filledSentence = sentence;
  let clozeAnswers = null;
  if (paper) {
    const { filled, answers } = fillClozeBlanks(sentence, paper, section);
    filledSentence = filled;
    clozeAnswers = answers;
  }

  try {
    const result = await chat([{ role: 'user', content: buildPrompt('analyzeSentence', {
      sentence: filledSentence,
      passage,
      clozeAnswers,
      sectionKind: section?.kind || 'reading',
    }, getCustomPrompts()) }]);
    let title = null;
    if (paper) {
      title = makeTitle('sentence', paper.title, sectionLabel, null);
      history.push({ id: makeId(), type: 'sentence', title, input: { sentence: filledSentence, passage }, output: result, timestamp: Date.now() });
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
