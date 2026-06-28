import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { config } from '../config.js';

const router = Router();

const uploadDir = path.join(config.root, 'frontend', 'static', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ts = Date.now();
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${ts}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(null, false);
    }
  },
});

router.post('/image', upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: '未上传文件或文件类型不支持' });
  // 读取文件并转为 base64 data URI（MiniMax 等要求 http(s):// 或 data:...;base64）
  const mime = req.file.mimetype;
  const data = fs.readFileSync(req.file.path);
  const base64 = data.toString('base64');
  // 同时保存文件到 public/uploads 供前端 <img src> 显示
  res.json({ url: `data:${mime};base64,${base64}`, path: `/uploads/${req.file.filename}` });
}, (err, req, res, next) => {
  res.status(400).json({ error: err.message });
});

export default router;
