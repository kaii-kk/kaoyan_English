import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { config, hasLLM, hasMsDict } from './config.js';
import papersRouter from './routes/papers.js';
import llmRouter from './routes/llm.js';
import dictRouter from './routes/dict.js';
import wordbookRouter from './routes/wordbook.js';
import studylogRouter from './routes/studylog.js';
import configRouter from './routes/config.js';
import uploadRouter from './routes/upload.js';
import essayRouter from './routes/essay.js';
import translationRouter from './routes/translation.js';

const app = express();
app.use(express.json({ limit: '2mb' }));

app.use('/api/papers', papersRouter);
app.use('/api/llm', llmRouter);
app.use('/api/dict', dictRouter);
app.use('/api/wordbook', wordbookRouter);
app.use('/api/study-log', studylogRouter);
app.use('/api/config', configRouter);
app.use('/api/upload', uploadRouter);
app.use('/api/essay', essayRouter);
app.use('/api/translation-answers', translationRouter);

app.get('/api/status', (req, res) => {
  const papersExist = fs.existsSync(config.papersFile);
  res.json({
    llm: hasLLM(),
    dict: hasMsDict(),
    papersLoaded: papersExist,
  });
});

const staticDir = path.join(config.root, 'frontend', 'static');
app.use(express.static(staticDir));

// 新题型 HTML 文件静态服务
const htmlNewDir = path.join(config.root, 'data', 'html-new');
app.use('/html-new', express.static(htmlNewDir));

// 答案数据
app.get('/data/answers.json', (req, res) => {
  res.sendFile(path.join(config.root, 'data', 'answers.json'));
});

app.listen(config.port, () => {
  console.log(`考研英语学习网站已启动: http://localhost:${config.port}`);
  console.log(`  LLM: ${hasLLM() ? '已配置' : '未配置(走 Mock)'}`);
  console.log(`  微软词典: ${hasMsDict() ? '已配置' : '未配置(走兜底)'}`);
  console.log(`  真题数据: ${fs.existsSync(config.papersFile) ? '已加载' : '未找到 data/papers.json，请先运行爬虫'}`);
});
