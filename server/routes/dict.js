import { Router } from 'express';
import { lookup } from '../dict/index.js';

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

export default router;
