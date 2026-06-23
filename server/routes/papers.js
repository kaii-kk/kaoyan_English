import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { readJson } from '../store/jsonStore.js';

const router = Router();
const SEED_FILE = path.join(config.dataDir, 'seed.json');

let cache = null;
let cacheKey = '';

function loadPapers() {
  const papersMtime = fs.existsSync(config.papersFile) ? fs.statSync(config.papersFile).mtimeMs : 0;
  const seedMtime = fs.existsSync(SEED_FILE) ? fs.statSync(SEED_FILE).mtimeMs : 0;
  const key = `${papersMtime}|${seedMtime}`;
  if (cache && key === cacheKey) return cache;
  const main = readJson(config.papersFile, { papers: [] }).papers || [];
  const seed = readJson(SEED_FILE, { papers: [] }).papers || [];
  const byId = new Map();
  for (const p of main) byId.set(p.id, p);
  for (const p of seed) byId.set(p.id, p); // seed 覆盖(示例数据)
  cache = { papers: [...byId.values()] };
  cacheKey = key;
  return cache;
}

export function getPapers() {
  return loadPapers().papers;
}

export function getPaper(id) {
  return loadPapers().papers.find((p) => p.id === id) || null;
}

router.get('/', (req, res) => {
  const list = getPapers().map((p) => ({
    id: p.id,
    year: p.year,
    examType: p.examType,
    title: p.title,
    sectionCount: (p.sections || []).length,
    isSample: Boolean(p.isSample),
  }));
  res.json({ papers: list });
});

router.get('/:id', (req, res) => {
  const paper = getPaper(req.params.id);
  if (!paper) return res.status(404).json({ error: 'not found' });
  res.json({ paper });
});

export default router;
