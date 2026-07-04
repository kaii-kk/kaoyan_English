import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', '..', 'data');

const router = Router();

router.get('/:year', (req, res) => {
  const { year } = req.params;
  const filePath = path.join(DATA_DIR, 'translation-answers', `${year}-answer-translation.json`);
  try {
    if (!fs.existsSync(filePath)) {
      return res.json(null);
    }
    const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
