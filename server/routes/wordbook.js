import { Router } from 'express';
import { config } from '../config.js';
import { readJson, writeJson, today } from '../store/jsonStore.js';

const router = Router();

function all() {
  return readJson(config.wordbookFile, []);
}

router.get('/', (req, res) => {
  const date = req.query.date;
  let items = all();
  if (date) items = items.filter((w) => w.date === date);
  res.json({ words: items });
});

// 预检查单词是否已存在（当天检查）
router.get('/check', (req, res) => {
  const { word } = req.query || {};
  if (!word) return res.status(400).json({ error: 'word required' });
  const items = all();
  const date = today();
  const exists = items.find((w) => w.date === date && w.word.toLowerCase() === word.toLowerCase());
  if (exists) {
    return res.json({ exists: true, word: exists.word, translation: exists.translation, date: exists.date });
  }
  res.json({ exists: false });
});

router.post('/', (req, res) => {
  const { word, translation, pos, context } = req.body || {};
  if (!word) return res.status(400).json({ error: 'word required' });
  const items = all();
  const date = today();
  // 当天重复检测
  const exists = items.find((w) => w.date === date && w.word.toLowerCase() === word.toLowerCase());
  if (exists) return res.json({ word: exists, duplicated: true });
  // 检测是否为词组
  const isPhrase = /\s/.test(word.trim());
  const entry = {
    date,
    word: word.trim(),
    translation: translation || '',
    pos: pos || (isPhrase ? 'phr.' : ''),
    context: context || '',
    createdAt: Date.now(),
  };
  items.push(entry);
  writeJson(config.wordbookFile, items);
  res.json({ word: entry, isPhrase });
});

router.delete('/:id', (req, res) => {
  const items = all().filter((w) => String(w.createdAt) !== req.params.id);
  writeJson(config.wordbookFile, items);
  res.json({ ok: true });
});

router.put('/:id', (req, res) => {
  const { word, translation, pos, context } = req.body || {};
  const items = all();
  const idx = items.findIndex(w => String(w.createdAt) === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'word not found' });
  if (word !== undefined) items[idx].word = word.trim();
  if (translation !== undefined) items[idx].translation = translation;
  if (pos !== undefined) items[idx].pos = pos;
  if (context !== undefined) items[idx].context = context;
  writeJson(config.wordbookFile, items);
  res.json({ word: items[idx] });
});

router.get('/export', (req, res) => {
  const date = req.query.date;
  let items = all();
  if (date && date !== 'all') items = items.filter((w) => w.date === date);
  const seen = new Set();
  const words = [];
  for (const w of items) {
    const k = w.word.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      words.push(w.word);
    }
  }
  const text = words.join('\n') + '\n';
  const fname = `wordbook-${date && date !== 'all' ? date : 'all'}.txt`;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
  res.send(text);
});

export default router;
