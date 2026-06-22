// 多源词典：参考 Zotero PDF Translate 的降级策略
// 查找链路：有道词典 → Free Dictionary API → Google Translate → 微软 Translator（需 key）
import { config, hasMsDict } from '../config.js';
import { getCached, setCache } from './cache.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

async function fetchJson(url, opts = {}) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, ...opts });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// === 有道词典（免费，无需 key，中英释义最丰富） ===
async function youdaoLookup(word) {
  const data = await fetchJson(`https://dict.youdao.com/jsonapi?q=${encodeURIComponent(word)}`);
  const result = { word, phonetic: '', translations: [], examples: [], source: 'youdao' };
  // 音标
  if (data.ec?.word?.[0]) {
    const w = data.ec.word[0];
    const us = w.usphone || w.ukphone || '';
    if (us) result.phonetic = `/${us}/`;
  }
  // 释义
  if (data.ec?.word?.[0]?.trs) {
    for (const tr of data.ec.word[0].trs) {
      const txt = tr.tr?.[0]?.l?.i?.[0] || '';
      if (txt) {
        const posMatch = txt.match(/^([a-z]+\.)\s*/);
        result.translations.push({
          pos: posMatch ? posMatch[1] : '',
          target: txt.replace(/^[a-z]+\.\s*/, ''),
          source: 'youdao',
        });
      }
    }
  }
  // 例句
  if (data.blng_sents_part?.['sentence-pair']) {
    for (const sp of data.blng_sents_part['sentence-pair'].slice(0, 3)) {
      if (sp['sentence']) result.examples.push(sp['sentence']);
    }
  }
  // 词组
  if (data.phrs?.phr) {
    for (const phr of data.phrs.phr.slice(0, 3)) {
      const phrase = phr.phr_head?.[0] || '';
      const meaning = phr.trs?.[0]?.tr?.[0]?.l?.i?.[0] || '';
      if (phrase && meaning) result.translations.push({ pos: 'phr.', target: `${phrase}: ${meaning}`, source: 'youdao' });
    }
  }
  if (!result.translations.length) throw new Error('Youdao: no translations');
  return result;
}

// === Free Dictionary API（英文释义 + 音标，无中文） ===
async function freeDictLookup(word) {
  const data = await fetchJson(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
  const entry = Array.isArray(data) ? data[0] : data;
  const result = { word, phonetic: '', translations: [], examples: [], source: 'free-dict' };
  result.phonetic = entry?.phonetic || entry?.phonetics?.find(p => p.text)?.text || '';
  if (entry?.meanings) {
    for (const m of entry.meanings.slice(0, 3)) {
      const pos = m.partOfSpeech || '';
      for (const d of m.definitions?.slice(0, 2) || []) {
        if (d.definition) result.translations.push({ pos, target: d.definition, source: 'free-dict' });
        if (d.example && result.examples.length < 3) result.examples.push(d.example);
      }
    }
  }
  if (!result.translations.length) throw new Error('FreeDict: no results');
  return result;
}

// === Google Translate（非官方，通用翻译降级） ===
async function googleTranslate(word) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&dt=at&q=${encodeURIComponent(word)}`;
  const data = await fetchJson(url);
  const result = { word, phonetic: '', translations: [], examples: [], source: 'google' };
  // data[0] = translations array, data[0][i][0] = translated text
  if (Array.isArray(data[0])) {
    const joined = data[0].map(t => t[0]).filter(Boolean).join('');
    result.translations.push({ pos: '', target: joined, source: 'google' });
  }
  // data[5] = alternative translations with phonetics
  if (data[0]?.[0]?.[3]) result.phonetic = data[0][0][3];
  if (!result.translations.length) throw new Error('Google: no translations');
  return result;
}

// === 微软 Translator（需 key） ===
async function msLookup(word) {
  const url = `${config.msTranslator.endpoint}/dictionary/lookup?api-version=3.0&from=en&to=zh-Hans`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': UA,
      'Ocp-Apim-Subscription-Key': config.msTranslator.key,
      'Ocp-Apim-Subscription-Region': config.msTranslator.region || 'global',
    },
    body: JSON.stringify([{ Text: word }]),
  });
  if (!res.ok) throw new Error(`MS Translator ${res.status}`);
  const data = await res.json();
  const result = { word, phonetic: '', translations: [], examples: [], source: 'microsoft' };
  for (const t of (data?.[0]?.translations || []).slice(0, 8)) {
    result.translations.push({
      pos: t.posTag || '',
      target: t.displayTarget || '',
      source: 'microsoft',
    });
  }
  if (!result.translations.length) throw new Error('MS: no translations');
  return result;
}

// === 统一入口 ===
export async function lookup(word) {
  const w = (word || '').trim();
  if (!w) return { word: '', phonetic: '', translations: [], examples: [], source: 'none' };

  // 检查缓存
  const cached = getCached(w);
  if (cached) return { ...cached, _fromCache: true };

  const errors = [];

  // 1. 有道词典
  try {
    const r = await youdaoLookup(w);
    setCache(w, r);
    return r;
  } catch (e) { errors.push('youdao: ' + e.message); }

  // 2. Free Dictionary API
  try {
    const r = await freeDictLookup(w);
    setCache(w, r);
    return r;
  } catch (e) { errors.push('free-dict: ' + e.message); }

  // 3. Google Translate
  try {
    const r = await googleTranslate(w);
    setCache(w, r);
    return r;
  } catch (e) { errors.push('google: ' + e.message); }

  // 4. 微软 Translator（需 key）
  if (hasMsDict()) {
    try {
      const r = await msLookup(w);
      setCache(w, r);
      return r;
    } catch (e) { errors.push('microsoft: ' + e.message); }
  }

  // 全部失败
  return {
    word: w,
    phonetic: '',
    translations: [{ pos: '', target: '（未查到释义）', source: 'none' }],
    examples: [],
    source: 'none',
    _errors: errors,
  };
}
