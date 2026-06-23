import { Router } from 'express';
import { chat } from '../llm/provider.js';
import { buildPrompt } from '../llm/prompts.js';
import { getCustomPrompts } from '../config.js';
import { getPaper } from './papers.js';

const router = Router();

router.post('/analyze-question', async (req, res) => {
  const { paperId, sectionIndex, questionIndex, passage: clientPassage } = req.body || {};
  const paper = getPaper(paperId);
  if (!paper) return res.status(404).json({ error: 'paper not found' });
  const section = paper.sections?.[sectionIndex];
  const q = section?.questions?.[questionIndex];
  if (!q) return res.status(404).json({ error: 'question not found' });
  const prompt = buildPrompt('analyzeQuestion', {
    paperTitle: paper.title,
    passage: clientPassage || section?.passage || '',
    stem: q.stem,
    options: q.options,
    answer: q.answer,
  }, getCustomPrompts());
  try {
    const result = await chat(prompt);
    res.json({ result });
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
  try {
    const result = await chat(buildPrompt('analyzePassage', { paperTitle: paper?.title, passage }, getCustomPrompts()));
    res.json({ result });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/analyze-sentence', async (req, res) => {
  const { sentence, passage } = req.body || {};
  if (!sentence) return res.status(400).json({ error: 'sentence required' });
  try {
    const result = await chat(buildPrompt('analyzeSentence', { sentence, passage }, getCustomPrompts()));
    res.json({ result });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

export default router;