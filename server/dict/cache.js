// 词典本地缓存：查过的词存到 data/dict-cache.json，避免重复请求
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

const CACHE_FILE = path.join(config.dataDir, 'dict-cache.json');
let cache = null;

function load() {
  if (cache !== null) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
  } catch {
    cache = {};
  }
  return cache;
}

export function getCached(word) {
  const key = word.toLowerCase().trim();
  return load()[key] || null;
}

export function setCache(word, result) {
  const key = word.toLowerCase().trim();
  const c = load();
  c[key] = { ...result, _cachedAt: Date.now() };
  // 限制缓存大小（最多 5000 词）
  const keys = Object.keys(c);
  if (keys.length > 5000) {
    const oldest = keys.sort((a, b) => (c[a]._cachedAt || 0) - (c[b]._cachedAt || 0))[0];
    delete c[oldest];
  }
  try {
    fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(c), 'utf-8');
  } catch {
    /* 写失败不影响查询 */
  }
}
