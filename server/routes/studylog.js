import { Router } from 'express';
import { config } from '../config.js';
import { readJson, writeJson, today } from '../store/jsonStore.js';

const router = Router();

function all() {
  return readJson(config.studylogFile, []);
}

router.get('/', (req, res) => {
  const date = req.query.date;
  let items = all();
  if (date) items = items.filter((l) => l.date === date);
  res.json({ logs: items });
});

router.post('/', (req, res) => {
  const { paperId, durationSec, wordsAdded, notes } = req.body || {};
  const items = all();
  const date = today();
  let entry = items.find((l) => l.date === date && l.paperId === (paperId || null));
  if (entry) {
    if (durationSec) entry.durationSec = (entry.durationSec || 0) + durationSec;
    if (wordsAdded) entry.wordsAdded = (entry.wordsAdded || 0) + wordsAdded;
    if (notes) entry.notes = notes;
  } else {
    entry = {
      date,
      paperId: paperId || null,
      durationSec: durationSec || 0,
      wordsAdded: wordsAdded || 0,
      notes: notes || '',
      createdAt: Date.now(),
    };
    items.push(entry);
  }
  writeJson(config.studylogFile, items);
  res.json({ log: entry });
});

router.post('/note', (req, res) => {
  const { date, notes } = req.body || {};
  if (!date) return res.status(400).json({ error: 'date required' });
  const items = all();
  let entry = items.find((l) => l.date === date && !l.paperId);
  if (entry) {
    entry.notes = notes;
  } else {
    entry = { date, paperId: null, durationSec: 0, wordsAdded: 0, notes: notes || '', createdAt: Date.now() };
    items.push(entry);
  }
  writeJson(config.studylogFile, items);
  res.json({ log: entry });
});

export default router;
