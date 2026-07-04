// 多源翻译模块（完整复刻 Zotero PDF Translate，所有 sentence-type provider）
// 参考: https://github.com/windingwind/zotero-pdf-translate

import { config, providers, llmProviders } from '../config.js';
import { HttpsProxyAgent } from 'https-proxy-agent';

const TIMEOUT = 10000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// 优先读取 config.translateApis.proxy，否则读环境变量
function getProxyUrl() {
  const p = config.translateApis?.proxy;
  if (p?.url) return p.url;
  return process.env.HTTPS_PROXY || process.env.https_proxy ||
         process.env.HTTP_PROXY  || process.env.http_proxy  || '';
}

function createAgent(url) {
  if (!url) return undefined;
  try { return new HttpsProxyAgent(url); } catch { return undefined; }
}

async function proxyFetch(url, options = {}) {
  const proxyUrl = getProxyUrl();
  const agent = createAgent(proxyUrl);
  const fetchOptions = {
    ...options,
    signal: AbortSignal.timeout(TIMEOUT),
    headers: { 'User-Agent': UA, ...(options.headers || {}) },
  };
  if (agent) {
    // HTTPS Proxy Agent 会自动处理 http:// 和 https:// URL
    fetchOptions.agent = agent;
  }
  const res = await fetch(url, fetchOptions);
  return res;
}

async function md5(str) {
  const crypto = await import('node:crypto');
  return crypto.createHash('md5').update(str).digest('hex');
}

async function sha256(str) {
  const crypto = await import('node:crypto');
  return crypto.createHash('sha256').update(str).digest('hex');
}

async function hmacSha256(str, key) {
  const crypto = await import('node:crypto');
  return crypto.createHmac('sha256', key).update(str).digest();
}

async function hmacSha1(str, key) {
  const crypto = await import('node:crypto');
  return crypto.createHmac('sha1', key).update(str).digest();
}

function base64(buffer) {
  return Buffer.from(buffer).toString('base64');
}

function encodeRFC5987ValueChars(str) {
  return encodeURIComponent(str)
    .replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/\*/g, '%2A')
    .replace(/%20/g, '+');
}

// ===== AES ECB 加密（CNKI 用）=====
async function aesEcbEncrypt(message, secret) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw', encoder.encode(secret), { name: 'AES-CBC' }, false, ['encrypt'],
  );
  const encodeStr = encoder.encode(message);
  const blocks = [];
  for (let i = 0; i < encodeStr.length; i += 16) {
    blocks.push(encodeStr.subarray(i, i + 16));
  }
  if (!blocks.length || blocks[blocks.length - 1].length === 16) {
    blocks.push(pkcs7Pad([]));
  } else {
    blocks[blocks.length - 1] = pkcs7Pad(blocks[blocks.length - 1]);
  }
  const zeros = new Uint8Array(16);
  const encryptedBlocks = await Promise.all(
    blocks.map((block) => crypto.subtle.encrypt({ name: 'AES-CBC', iv: block }, key, zeros)),
  );
  const encrypted = new Uint8Array(encryptedBlocks.length * 16);
  let offset = 0;
  for (const block of encryptedBlocks) {
    encrypted.set(new Uint8Array(block).subarray(0, 16), offset);
    offset += 16;
  }
  return encrypted;
}

function pkcs7Pad(block) {
  const padding = 16 - block.length;
  const pad = new Uint8Array(padding);
  pad.fill(padding);
  return new Uint8Array([...block, ...pad]);
}

// ===== 工具函数 =====

function langCode(str) {
  str = (str || 'auto').toLowerCase();
  if (str === 'zh-tw' || str === 'zh-hk' || str === 'zh-mo') return 'zh-tw';
  return str.split('-')[0];
}

function deepLLang(lang) {
  const map = {
    'pt-BR': 'PT-BR', 'pt-PT': 'PT-PT',
    'zh-CN': 'ZH-HANS', 'zh-HK': 'ZH-HANT', 'zh-MO': 'ZH-HANT',
    'zh-SG': 'ZH-HANS', 'zh-TW': 'ZH-HANT',
  };
  return map[lang] || lang.split('-')[0].toUpperCase();
}

function caiyunLang(lang) {
  const tw = ['zh-HK', 'zh-MO', 'zh-TW'];
  return tw.includes(lang) ? 'zhHant' : lang.split('-')[0];
}

function xfLang(lang, useNiutrans) {
  if (useNiutrans) {
    if (['zh-CN', 'zh-SG', 'zh'].includes(lang)) return 'cn';
    if (['zh-HK', 'zh-MO', 'zh-TW'].includes(lang)) return 'cht';
    return lang.split('-')[0];
  }
  if (/^zh[-_]?\w/.test(lang)) return 'cn';
  return lang.split('-')[0];
}

function nllbLang(lang) {
  const tw = ['zh-HK', 'zh-MO', 'zh-TW'];
  if (tw.includes(lang)) return 'zho_Hant';
  const map = {
    en: 'eng_Latn', zh: 'zho_Hans', ja: 'jpn_Jpan', ko: 'kor_Hang',
    fr: 'fra_Latn', es: 'spa_Latn', de: 'deu_Latn', it: 'ita_Latn',
    nl: 'nld_Latn', pt: 'por_Latn', ru: 'rus_Cyrl', ar: 'arb_Arab',
    tr: 'tur_Latn', vi: 'vie_Latn', th: 'tha_Thai', id: 'ind_Latn',
    ms: 'zsm_Latn', hi: 'hin_Deva', bn: 'ben_Beng', ur: 'urd_Arab',
    he: 'heb_Hebr', pl: 'pol_Latn', ro: 'ron_Latn', cs: 'ces_Latn',
    hu: 'hun_Latn', sv: 'swe_Latn', da: 'dan_Latn', fi: 'fin_Latn',
    el: 'ell_Grek', uk: 'ukr_Cyrl', km: 'khm_Khmr',
  };
  return map[lang] || map[lang.split('-')[0]] || lang;
}

function qwenLang(lang) {
  const map = {
    en: 'English', zh: 'Chinese', 'zh-CN': 'Chinese',
    'zh-HK': 'Traditional Chinese', 'zh-MO': 'Traditional Chinese',
    'zh-SG': 'Chinese', 'zh-TW': 'Traditional Chinese',
    ja: 'Japanese', ko: 'Korean', fr: 'French', es: 'Spanish',
    de: 'German', it: 'Italian', nl: 'Dutch', pt: 'Portuguese',
    ru: 'Russian', ar: 'Arabic', tr: 'Turkish', vi: 'Vietnamese',
    th: 'Thai', id: 'Indonesian', ms: 'Malay', hi: 'Hindi',
    bn: 'Bengali', ur: 'Urdu', fa: 'Persian', he: 'Hebrew',
    pl: 'Polish', ro: 'Romanian', cs: 'Czech', hu: 'Hungarian',
    sv: 'Swedish', da: 'Danish', fi: 'Finnish', el: 'Greek',
    no: 'Norwegian', uk: 'Ukrainian', km: 'Khmer',
  };
  return map[lang] || lang.split('-')[0];
}

function mtranserverLang(lang, useVersionLabel) {
  const map = { zh: 'zh-Hans', 'zh-CN': 'zh-Hans', 'zh-HK': 'zh-Hant', 'zh-MO': 'zh-Hant', 'zh-SG': 'zh-Hans', 'zh-TW': 'zh-Hant' };
  return useVersionLabel && map[lang] ? map[lang] : lang.split('-')[0];
}

// ===== Provider Factory =====

class TranslationManager {
  constructor() {
    this.providers = new Map();
    this._bingTokenCache = null;
    this._bingTokenExp = 0;
    this._cnkiTokenCache = null;
    this._cnkiTokenExp = 0;
    this._haiciAppIdCache = null;
    this._haiciAppIdExp = 0;
    this._registerAll();
  }

  _registerAll() {
    // ===== 免 Key 源 =====
    this._reg('google',      'Google',        true,  googleTranslate);
    this._reg('bing',        '必应',          true,  bingTranslate);
    this._reg('deeplx',      'DeepLX',        true,  deepLXTranslate);
    this._reg('volcengine',  '火山翻译',       true,  volcengineWebTranslate);
    this._reg('transmart',  '腾讯TranSmart', true,  tencentTranSmartTranslate);
    this._reg('cnki',       'CNKI',          true,  cnkiTranslate);
    this._reg('haici',      '海词',          true,  haiciTranslate);
    this._reg('mymemory',   'MyMemory',      true,  myMemoryTranslate);
    this._reg('youdao_web', '有道网页',      true,  youdaoWebTranslate);

    // ===== 需要 Key 的源 =====
    this._reg('aliyun',      '阿里云机器翻译',    false, aliyunTranslate);
    this._reg('baidu',       '百度翻译',          false, baiduTranslate);
    this._reg('deepl',       'DeepL',             false, deeplTranslate);
    this._reg('microsoft',   'Microsoft Azure',    false, microsoftTranslate);
    this._reg('tencent',     '腾讯云翻译',         false, tencentCloudTranslate);
    this._reg('huoshan',     '火山引擎',           false, huoshanTranslate);
    this._reg('youdaozhiyun','有道智云',          false, youdaoZhiyunTranslate);
    this._reg('caiyun',      '彩云小译',          false, caiyunTranslate);
    this._reg('xftrans',     '讯飞翻译',          false, xftransTranslate);
    this._reg('niutrans',    'NiuTrans',          false, niutransTranslate);
    this._reg('nllb',        'NLLB',              false, nllbTranslate);
    this._reg('openl',       'OpenL',             false, openlTranslate);
    this._reg('qwenmt',      '通义千问-MT',       false, qwenmtTranslate);
    this._reg('mtranserver', 'Mtranserver',       false, mtranserverTranslate);
    this._reg('deeplcustom', 'DeepLX(Custom)',   false, deeplCustomTranslate);
    this._reg('gemini',      'Gemini',            false, geminiTranslate);
    this._reg('chatgpt',     'ChatGPT',           false, chatgptTranslate);
    this._reg('claude',      'Claude',            false, claudeTranslate);
    this._reg('libretranslate', 'LibreTranslate', false, libreTranslate);
    this._reg('ollama',         'Ollama',         false, ollamaTranslate);
  }

  _reg(id, name, isKeyless, fn) {
    this.providers.set(id, { id, name, isKeyless, translate: fn });
  }

  get defaultOrder() {
    // Use providers array from config.js — filter enabled & configured, sort by order
    const active = providers.filter(p => p.enabled && p.configured);
    active.sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    return active.map(p => p.id);
  }

  _buildOrder(preferredId) {
    return [preferredId, ...this.defaultOrder.filter(id => id !== preferredId)];
  }

  async translate(text, from = 'en', to = 'zh-CN', preferredEngineId = '') {
    let order;
    if (preferredEngineId) {
      const pid = this._nameToId(preferredEngineId);
      if (!pid) {
        const available = Array.from(this.providers.values()).map(p => p.name).join('、');
        throw new Error('未知翻译引擎: ' + preferredEngineId + '，可用引擎：' + available);
      }
      order = this._buildOrder(pid);
    } else {
      order = this.defaultOrder;
    }

    const errors = [];
    for (const pid of order) {
      const provider = this.providers.get(pid);
      if (!provider) continue;
      try {
        const target = await provider.translate(text, from, to);
        return { source: text, target, engine: provider.name };
      } catch (e) {
        errors.push(`${provider.name}: ${e.message}`);
      }
    }
    throw new Error('所有翻译源均不可用：' + errors.slice(0, 3).join('; '));
  }

  _nameToId(name) {
    for (const [id, p] of this.providers) {
      if (p.name === name) return id;
    }
    return null;
  }

  listProviders() {
    return Array.from(this.providers.values()).map(p => ({
      id: p.id, name: p.name, isKeyless: p.isKeyless,
    }));
  }
}

const manager = new TranslationManager();

// ===========================
// ===== 免 Key 翻译源 =====
// ===========================

// ----- Google tk 算法已移至 google-tk.js -----
async function googleTranslate(text, from, to) {
  const langFrom = from === 'auto' ? 'auto' : from.split('-')[0];
  const langTo = to.split('-')[0];
  // Google translate with client=gtx works without tk token
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${langFrom}&tl=${langTo}&hl=en&dt=at&dt=bd&dt=ex&dt=ld&dt=md&dt=qca&dt=rw&dt=rm&dt=ss&dt=t&source=bh&ssel=0&tsel=0&kc=1&q=${encodeURIComponent(text)}`;
  const res = await proxyFetch(url);
  const data = await res.json();
  let tgt = '';
  for (let i = 0; i < data[0].length; i++) {
    if (data[0][i] && data[0][i][0]) tgt += data[0][i][0];
  }
  if (!tgt) throw new Error('Google parse failed');
  return tgt;
}

// ----- Bing（复刻 bing.ts，用 edge.microsoft.com Bearer token）-----
async function bingTranslate(text, from, to) {
  const now = Date.now();
  let token = manager._bingTokenCache;
  if (!token || now > manager._bingTokenExp) {
    const r = await proxyFetch('https://edge.microsoft.com/translate/auth', {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/113.0.0.0 Safari/537.36 Edg/113.0.1774.42' },
    });
    if (!r.ok) throw new Error('Bing token failed: ' + r.status);
    token = await r.text();
    manager._bingTokenCache = token;
    manager._bingTokenExp = now + 5 * 60 * 1000;
  }
  const langFrom = from === 'auto' ? 'auto' : from.split('-')[0];
  const langTo = to.split('-')[0];
  const apiUrl = `https://api-edge.cognitive.microsofttranslator.com/translate?from=${langFrom}&to=${langTo}&api-version=3.0&includeSentenceLength=true`;
  const res = await proxyFetch(apiUrl, {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + token,
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/113.0.0.0 Safari/537.36 Edg/113.0.1774.42',
    },
    body: JSON.stringify([{ text }]),
  });
  const data = await res.json();
  if (!res.ok) throw new Error('Bing API error: ' + JSON.stringify(data));
  return data[0].translations[0].text;
}

// ----- DeepLX（复刻 deeplx.ts，完整 JSON-RPC）-----
async function deepLXTranslate(text, from, to) {
  const id = 1000 * (Math.floor(Math.random() * 99999) + 8300000) + 1;
  const baseUrl = config.translateApis?.deeplx?.endpoint || 'https://www2.deepl.com/jsonrpc';
  const langFrom = deepLLang(from);
  const langTo = deepLLang(to);
  const ICounts = (text.match(/i/g) || []).length + 1;
  const ts = Date.now();
  let reqBody = JSON.stringify({
    jsonrpc: '2.0', method: 'LMT_handle_texts', id,
    params: {
      texts: [{ text, requestAlternatives: 3 }],
      splitting: 'newlines',
      lang: { source_lang_user_selected: langFrom, target_lang: langTo },
      timestamp: ts - (ts % ICounts) + ICounts,
      commonJobParams: { wasSpoken: false, transcribe_as: '' },
    },
  });
  if ((id + 5) % 29 === 0 || (id + 3) % 13 === 0) {
    reqBody = reqBody.replace('"method":"', '"method" : "');
  } else {
    reqBody = reqBody.replace('"method":"', '"method": "');
  }
  const res = await proxyFetch(`${baseUrl}?client=chrome-extension,1.28.0&method=LMT_handle_jobs`, {
    method: 'POST',
    headers: {
      'Accept': '*/*', 'Authorization': 'None', 'Cache-Control': 'no-cache',
      'Content-Type': 'application/json',
      'Origin': 'chrome-extension://cofdbpoegempjloogbagkncekinflcnj',
      'Referer': 'https://www.deepl.com/',
      'User-Agent': 'DeepLBrowserExtension/1.28.0 Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/127.0.0.0 Safari/537.36',
    },
    body: reqBody,
  });
  const data = await res.json();
  if (!res.ok) throw new Error('DeepLX error: ' + JSON.stringify(data));
  return data.result.texts[0].text;
}

// ----- 火山翻译网页版（复刻 huoshanweb.ts）-----
async function volcengineWebTranslate(text, from, to) {
  const url = 'https://translate.volcengine.com/crx/translate/v1';
  const langFrom = langCode(from);
  const langTo = langCode(to);
  const res = await proxyFetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source_language: langFrom, target_language: langTo, text }),
  });
  const data = await res.json();
  if (data?.translation) return String(data.translation).trim();
  throw new Error('Volcengine Web failed: ' + JSON.stringify(data));
}

// ----- 腾讯 TranSmart（复刻 tencenttransmart.ts）-----
async function tencentTranSmartTranslate(text, from, to) {
  const url = 'https://transmart.qq.com/api/imt';
  const langFrom = langCode(from);
  const langTo = langCode(to);
  const res = await proxyFetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/110.0.0.0 Safari/537.36',
      'referer': 'https://transmart.qq.com/zh-CN/index',
    },
    body: JSON.stringify({
      header: { fn: 'auto_translation', client_key: 'browser-chrome-110.0.0-Mac OS-df4bd4c5-a65d-44b2-a40f-42f34f3535f2-1677486696487' },
      type: 'plain', model_category: 'normal',
      source: { lang: langFrom, text_list: [text] },
      target: { lang: langTo },
    }),
  });
  const data = await res.json();
  if (!data?.auto_translation) throw new Error('Tencent TranSmart failed: ' + JSON.stringify(data));
  return data.auto_translation.join('\n').trim();
}

// ----- CNKI 知网（复刻 cnki.ts，Token + AES 加密）-----
async function cnkiTranslate(text, from, to) {
  const now = Date.now();
  let token = manager._cnkiTokenCache;
  if (!token || now > manager._cnkiTokenExp) {
    const r = await proxyFetch('https://dict.cnki.net/fyzs-front-api/getToken');
    const d = await r.json();
    if (d?.code === 200) {
      token = d.token;
      manager._cnkiTokenCache = token;
      manager._cnkiTokenExp = now + 5 * 60 * 1000;
    } else throw new Error('CNKI token failed');
  }
  const encrypted = await aesEcbEncrypt(text, '4e87183cfd3a45fe');
  const words = base64(encrypted).replace(/\//g, '_').replace(/\+/g, '-');
  const res = await proxyFetch('https://dict.cnki.net/fyzs-front-api/translate/literaltranslation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json;charset=UTF-8', 'Token': token },
    body: JSON.stringify({ words, translateType: null }),
  });
  const data = await res.json();
  if (data?.data?.isInputVerificationCode) throw new Error('CNKI access temporarily banned. Visit dict.cnki.net to verify.');
  const tgt = data?.data?.mResult;
  if (tgt) return String(tgt).trim();
  throw new Error('CNKI failed: ' + JSON.stringify(data));
}

// ----- 海词（复刻 haici.ts，Microsoft Translator AppId）-----
async function haiciTranslate(text, from, to) {
  const now = Date.now();
  let appId = manager._haiciAppIdCache;
  if (!appId || now > manager._haiciAppIdExp) {
    const r = await proxyFetch('http://capi.dict.cn/fanyi.php', { headers: { 'Referer': 'http://fanyi.dict.cn/' } });
    const html = await r.text();
    const m = html.match(/"(.+)"/);
    if (!m) throw new Error('Haici AppId parse failed');
    appId = m[1];
    manager._haiciAppIdCache = appId;
    manager._haiciAppIdExp = now + 60 * 60 * 1000;
  }
  const langFrom = from === 'auto' ? 'auto' : from.split('-')[0];
  const langTo = to.split('-')[0];
  const url = `http://api.microsofttranslator.com/V2/Ajax.svc/TranslateArray?appId=${appId}&from=${langFrom}&to=${langTo}&texts=["${encodeURIComponent(text.replace(/"/g, '\\"'))}"]`;
  const res = await proxyFetch(url);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('Haici parse failed: ' + JSON.stringify(data));
  return data.map(item => item.TranslatedText).join('');
}

// ----- MyMemory -----
async function myMemoryTranslate(text, from, to) {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${from}|${to.replace('-', '')}`;
  const res = await proxyFetch(url);
  const data = await res.json();
  if (data?.responseStatus === 200 && data?.responseData?.translatedText) return data.responseData.translatedText;
  throw new Error('MyMemory failed');
}

// ----- 有道网页版（无 Key，有反爬）-----
async function youdaoWebTranslate(text, from, to) {
  const url = 'https://fanyi.youdao.com/translate_o?smartresult=dict&smartresult=rule';
  const salt = Date.now().toString();
  const sign = await md5(`fanyideskweb${text}${salt}mmbP%A-r6U3Dw(nxxOvN`);
  const res = await proxyFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Referer': 'https://fanyi.youdao.com/', 'Origin': 'https://fanyi.youdao.com' },
    body: new URLSearchParams({ i: text, from, to, smartresult: 'dict', client: 'fanyideskweb', salt, sign, doctype: 'json', version: '2.1', keyfrom: 'fanyi.web', action: 'FY_BY_CLICKBUTTION' }).toString(),
  });
  const data = await res.json();
  const translation = data?.translateResult?.[0]?.[0]?.tgt;
  if (translation) return translation;
  throw new Error('Youdao web failed');
}

// ===========================
// ===== 需要 Key 的翻译源 =====
// ===========================

// ----- 阿里云机器翻译（复刻 aliyun.ts）-----
async function aliyunTranslate(text, from, to) {
  const secret = config.translateApis?.aliyun;
  if (!secret?.accessKeyId || !secret?.accessKeySecret) throw new Error('Aliyun not configured');
  const endpoint = secret.endpoint || 'https://mt.aliyuncs.com/';
  const action = secret.action || 'TranslateGeneral';
  const scene = secret.scene || 'general';
  const accessKeyId = secret.accessKeyId;
  const accessKeySecret = secret.accessKeySecret;

  const encodedBody = `AccessKeyId=${accessKeyId}&Action=${action}&Format=JSON&FormatType=text&Scene=${scene}&SignatureMethod=HMAC-SHA1&SignatureNonce=${Math.random().toString(36).slice(2, 14)}&SignatureVersion=1.0&SourceLanguage=auto&SourceText=${encodeRFC5987ValueChars(text)}&TargetLanguage=${langCode(to)}&Timestamp=${encodeURIComponent(new Date().toISOString())}&Version=2018-10-12`;
  const stringToSign = `POST&%2F&${encodeURIComponent(encodedBody)}`;
  const signature = base64(await hmacSha1(stringToSign, `${accessKeySecret}&`));
  const res = await proxyFetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `${encodedBody}&Signature=${encodeURIComponent(signature)}`,
  });
  const data = await res.json();
  if (data?.Code !== '200') throw new Error('Aliyun error: ' + data?.Code + ':' + data?.Message);
  return data.Data.Translated;
}

// ----- 百度翻译官方 API（复刻 baidu.ts）-----
async function baiduTranslate(text, from, to) {
  const { appid, key } = config.translateApis?.baidu || {};
  if (!appid || !key) throw new Error('Baidu not configured');
  const salt = Date.now().toString();
  const sign = await md5(appid + text + salt + key);
  const url = `https://fanyi-api.baidu.com/api/trans/vip/translate?q=${encodeURIComponent(text)}&appid=${appid}&from=${from.split('-')[0]}&to=${to.split('-')[0]}&salt=${salt}&sign=${sign}&action=0&needIntervene=1`;
  const res = await proxyFetch(url);
  const data = await res.json();
  if (data?.error_code) throw new Error('Baidu error: ' + data.error_code + ':' + data.error_msg);
  let tgt = '';
  for (const item of (data?.trans_result || [])) tgt += item.dst;
  if (tgt) return tgt;
  throw new Error('Baidu failed');
}

// ----- DeepL（复刻 deepl.ts）-----
async function deeplTranslate(text, from, to) {
  const { key } = config.translateApis?.deepl || {};
  if (!key) throw new Error('DeepL not configured');
  const isFree = key.endsWith(':fx');
  const url = isFree ? 'https://api-free.deepl.com/v2/translate' : 'https://api.deepl.com/v2/translate';
  const [actualKey, glossaryId] = key.split('#');
  const res = await proxyFetch(url, {
    method: 'POST',
    headers: { 'Authorization': 'DeepL-Auth-Key ' + actualKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: [text],
      source_lang: deepLLang(from),
      target_lang: deepLLang(to),
      glossary_id: glossaryId || undefined,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error('DeepL error: ' + JSON.stringify(data));
  return data.translations[0].text;
}

// ----- Microsoft Azure 翻译（复刻 microsoft.ts）-----
async function microsoftTranslate(text, from, to) {
  const { key, region } = config.translateApis?.microsoft || {};
  if (!key) throw new Error('Microsoft not configured');
  const headers = { 'Content-Type': 'application/json', 'Ocp-Apim-Subscription-Key': key };
  if (region && region !== 'global') headers['Ocp-Apim-Subscription-Region'] = region;
  const res = await proxyFetch(`https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&to=${to}`, {
    method: 'POST', headers,
    body: JSON.stringify([{ Text: text }]),
  });
  const data = await res.json();
  if (!res.ok) throw new Error('Microsoft error: ' + JSON.stringify(data));
  const result = data[0]?.translations[0]?.text;
  if (!result) throw new Error('Microsoft parse error');
  return result;
}

// ----- 腾讯云翻译（复刻 tencent.ts）-----
async function tencentCloudTranslate(text, from, to) {
  const { secretId, secretKey, region, projectId } = config.translateApis?.tencent || {};
  if (!secretId || !secretKey) throw new Error('Tencent not configured');
  const r = region || 'ap-shanghai';
  const p = projectId || '0';
  const nonce = '9744';
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const paramsObj = {
    Action: 'TextTranslate', Language: 'zh-CN', Nonce: nonce, ProjectId: p,
    Region: r, SecretId: secretId, Source: langCode(from), SourceText: '#$#', Target: langCode(to),
    Timestamp: timestamp, Version: '2018-03-21',
  };
  const rawStr = Object.keys(paramsObj).sort().map(k => `${k}=${paramsObj[k]}`).join('&');
  const sha1Str = encodeRFC5987ValueChars(base64(await hmacSha1(`POSTtmt.tencentcloudapi.com/?${rawStr.replace('#$#', text)}`, secretKey)));
  const res = await proxyFetch('https://tmt.tencentcloudapi.com', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: `${rawStr.replace('#$#', encodeRFC5987ValueChars(text))}&Signature=${sha1Str}`,
  });
  const data = await res.json();
  if (data?.Response?.Error) throw new Error('Tencent error: ' + data.Response.Error.Code + ':' + data.Response.Error.Message);
  return data?.Response?.TargetText || '';
}

// ----- 火山引擎 API Key 版（复刻 huoshan.ts）-----
async function huoshanTranslate(text, from, to) {
  const { accessKeyId, accessKeySecret } = config.translateApis?.huoshan || {};
  if (!accessKeyId || !accessKeySecret) throw new Error('Huoshan not configured');
  const now = new Date();
  const currTime = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const requestBody = { TargetLanguage: langCode(to), TextList: [text] };
  const XContentSha256 = (await sha256(JSON.stringify(requestBody))).toString('hex');
  const header = { 'Content-Type': 'application/json', 'X-Date': currTime, 'X-Content-Sha256': XContentSha256 };
  const canonicalRequest = ['POST', '/', 'Action=TranslateText&Version=2020-06-01',
    Object.keys(header).sort().map(k => `${k.toLocaleLowerCase()}:${header[k]}`).join('\n'),
    Object.keys(header).sort().map(k => k.toLocaleLowerCase()).join(';'), XContentSha256].join('\n');
  const hashCanonicalRequest = (await sha256(canonicalRequest)).toString('hex');
  const signingStr = ['HMAC-SHA256', currTime, `${currTime}/cn-north-1/translate/request`, hashCanonicalRequest].join('\n');
  const kDate = await hmacSha256(currTime, accessKeySecret);
  const kRegion = await hmacSha256('cn-north-1', kDate);
  const kService = await hmacSha256('translate', kRegion);
  const sign = (await hmacSha256(signingStr, kService)).toString('hex');
  header['Authorization'] = `HMAC-SHA256 Credential=${accessKeyId}/${currTime}/cn-north-1/translate/request, SignedHeaders=${Object.keys(header).sort().map(k => k.toLocaleLowerCase()).join(';')}, Signature=${sign}`;
  const res = await proxyFetch('https://translate.volcengineapi.com/?Action=TranslateText&Version=2020-06-01', {
    method: 'POST', headers: header, body: JSON.stringify(requestBody),
  });
  const data = await res.json();
  if (!res.ok) throw new Error('Huoshan API error: ' + JSON.stringify(data));
  return data?.TranslationList?.[0]?.Translation || '';
}

// ----- 有道智云（复刻 youdaozhiyun.ts）-----
async function youdaoZhiyunTranslate(text, from, to) {
  const { appid, appkey, vocabId } = config.translateApis?.youdaozhiyun || {};
  if (!appid || !appkey) throw new Error('Youdao Zhiyun not configured');
  const salt = Date.now().toString();
  const curtime = Math.floor(Date.now() / 1000).toString();
  const truncate = text.length <= 20 ? text : text.slice(0, 10) + text.length + text.slice(-10);
  const signStr = appid + truncate + salt + curtime + appkey;
  const sign = (await sha256(signStr)).toString('hex');
  const domain = config.translateApis?.youdaozhiyun?.domain || 'general';
  const url = `https://openapi.youdao.com/api?q=${encodeRFC5987ValueChars(text)}&appKey=${appid}&salt=${salt}&from=${from}&to=${to}&sign=${sign}&signType=v3&curtime=${curtime}&vocabId=${vocabId || ''}&domain=${domain}`;
  const res = await proxyFetch(url, { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  const data = await res.json();
  if (parseInt(data?.errorCode) !== 0) throw new Error('Youdao Zhiyun error: ' + data?.errorCode);
  return (data?.translation || []).join('');
}

// ----- 彩云小译（复刻 caiyun.ts）-----
async function caiyunTranslate(text, from, to) {
  const { token } = config.translateApis?.caiyun || {};
  if (!token) throw new Error('Caiyun not configured');
  const param = `${caiyunLang(from)}2${caiyunLang(to)}`;
  const res = await proxyFetch('http://api.interpreter.caiyunai.com/v1/translator', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-authorization': `token ${token}` },
    body: JSON.stringify({ source: [text], trans_type: param, request_id: Date.now() / 10000, detect: true }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error('Caiyun error: ' + JSON.stringify(data));
  return data?.target?.[0] || '';
}

// ----- 讯飞翻译（复刻 xftrans.ts）-----
async function xftransTranslate(text, from, to) {
  const { appid, apiSecret, apiKey, engine } = config.translateApis?.xftrans || {};
  if (!appid || !apiSecret || !apiKey) throw new Error('Xftrans not configured');
  const useNiutrans = engine === 'niutrans';
  const host = useNiutrans ? 'ntrans.xfyun.cn' : 'itrans.xfyun.cn';
  const hostUrl = useNiutrans ? 'https://ntrans.xfyun.cn/v2/ots' : 'https://itrans.xfyun.cn/v2/its';
  const uri = useNiutrans ? '/v2/ots' : '/v2/its';
  const fromL = xfLang(from, useNiutrans);
  const toL = xfLang(to, useNiutrans);
  const body = { common: { app_id: appid }, business: { from: fromL, to: toL }, data: { text: base64(new TextEncoder().encode(text).buffer) } };
  const date = new Date().toUTCString();
  const digest = 'SHA-256=' + base64(await sha256(JSON.stringify(body)));
  const sigOrigin = `host: ${host}\ndate: ${date}\nPOST ${uri} HTTP/1.1\ndigest: ${digest}`;
  const signature = base64(await hmacSha256(sigOrigin, apiSecret));
  const authorization = `api_key="${apiKey}", algorithm="hmac-sha256", headers="host date request-line digest", signature="${signature}"`;
  const res = await proxyFetch(hostUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json,version=1.0', Host: host, Date: date, Digest: digest, Authorization: authorization },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error('Xftrans error: ' + JSON.stringify(data));
  return data?.data?.result?.trans_result?.dst || '';
}

// ----- NiuTrans（复刻 niutrans.ts）-----
async function niutransTranslate(text, from, to) {
  const { apikey, endpoint, dictNo, memoryNo } = config.translateApis?.niutrans || {};
  if (!apikey) throw new Error('Niutrans not configured');
  const ep = endpoint || 'https://niutrans.com/niuInterface';
  const isNeu = ep.includes('trans.neu.edu.cn');
  const requestUrl = isNeu ? `${ep}/textTranslation?apikey=${apikey}` : `${ep}/textTranslation?pluginType=zotero&apikey=${apikey}`;
  const body = isNeu
    ? { from: langCode(from), to: langCode(to), src_text: text }
    : { from: langCode(from), to: langCode(to), termDictionaryLibraryId: dictNo, translationMemoryLibraryId: memoryNo, realmCode: 99, source: 'zotero', src_text: text };
  const res = await proxyFetch(requestUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/plain, */*' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error('Niutrans error: ' + data?.code + ':' + data?.msg);
  if (isNeu) {
    let tgt = '';
    for (const s of (data?.data?.[0]?.sentences || [])) tgt += s.data;
    return tgt;
  }
  return data?.data?.tgt_text || '';
}

// ----- NLLB（复刻 nllb.ts）-----
async function nllbTranslate(text, from, to) {
  const { endpoint, model } = config.translateApis?.nllb || {};
  if (!endpoint) throw new Error('NLLB not configured');
  const isServe = model === 'nllb-serve';
  if (isServe) {
    const res = await proxyFetch(`${endpoint}/translate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: text, src_lang: nllbLang(from), tgt_lang: nllbLang(to) }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error('NLLB error: ' + JSON.stringify(data));
    return data?.translation?.[0] || '';
  } else {
    const res = await proxyFetch(`${endpoint}/api/v4/translator?text=${encodeURIComponent(text)}&source=${nllbLang(from)}&target=${nllbLang(to)}`, {
      headers: { accept: 'application/json' },
    });
    const data = await res.json();
    if (!res.ok) throw new Error('NLLB error: ' + JSON.stringify(data));
    return data?.result || '';
  }
}

// ----- OpenL（复刻 openl.ts）-----
async function openlTranslate(text, from, to) {
  const { services, apikey } = config.translateApis?.openl || {};
  if (!services || !apikey) throw new Error('OpenL not configured');
  const serviceList = services.split(',');
  const res = await proxyFetch('https://api.openl.club/group/translate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ apikey, services: serviceList, text, source_lang: langCode(from), target_lang: langCode(to) }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error('OpenL error: ' + JSON.stringify(data));
  delete data.status;
  const keys = Object.keys(data);
  if (keys.length === 1 && data[keys[0]]?.status) return data[keys[0]].result;
  let tgt = '';
  for (const k of keys) {
    if (data[k]?.status) tgt += `[${k}] ${data[k].result}\n`;
  }
  if (!tgt) throw new Error('OpenL: all services failed');
  return tgt.trim();
}

// ----- 通义千问-MT（复刻 qwenmt.ts）-----
async function qwenmtTranslate(text, from, to) {
  const { apikey, endpoint, model, domains } = config.translateApis?.qwenmt || {};
  if (!apikey) throw new Error('QwenMT not configured');
  const apiUrl = (endpoint || 'https://dashscope.aliyuncs.com/compatible-mode') + '/v1/chat/completions';
  const res = await proxyFetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apikey}` },
    body: JSON.stringify({
      model: model || 'qwen-mt-plus',
      messages: [{ role: 'user', content: text }],
      translation_options: { source_lang: 'auto', target_lang: qwenLang(to), domains: domains || '' },
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error('QwenMT error: ' + JSON.stringify(data));
  return data?.choices?.[0]?.message?.content?.replace(/^\n\n/, '') || '';
}

// ----- Mtranserver（复刻 mtranserver.ts）-----
async function mtranserverTranslate(text, from, to) {
  const { endpoint, token, versionLabel } = config.translateApis?.mtranserver || {};
  if (!endpoint) throw new Error('Mtranserver not configured');
  const res = await proxyFetch(`${endpoint}/translate`, {
    method: 'POST',
    headers: { authorization: token || '', 'content-type': 'application/json' },
    body: JSON.stringify({ text, from: mtranserverLang(from, versionLabel), to: mtranserverLang(to, versionLabel) }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error('Mtranserver error: ' + JSON.stringify(data));
  const result = data?.result;
  if (!result) throw new Error('Mtranserver parse error');
  return result;
}

// ----- DeepLX Custom（复刻 deeplcustom.ts）-----
async function deeplCustomTranslate(text, from, to) {
  const { endpoint } = config.translateApis?.deeplcustom || {};
  if (!endpoint) throw new Error('DeepLX Custom not configured');
  const res = await proxyFetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ text, source_lang: langCode(from).toUpperCase(), target_lang: langCode(to).toUpperCase() }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error('DeepLX Custom error: ' + JSON.stringify(data));
  return data?.data || '';
}

// ----- LibreTranslate -----
async function libreTranslate(text, from, to) {
  const { url, key } = config.translateApis?.libretranslate || {};
  if (!url) throw new Error('LibreTranslate not configured');
  const body = { q: text, source: langCode(from), target: langCode(to), format: 'text' };
  if (key) body.api_key = key;
  const res = await proxyFetch(`${url.replace(/\/$/, '')}/translate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (data?.error) throw new Error('LibreTranslate error: ' + data.error);
  if (!res.ok) throw new Error('LibreTranslate error: ' + res.status);
  return data?.translatedText || '';
}

// ----- Ollama（本地 LLM 翻译）-----
async function ollamaTranslate(text, from, to) {
  const { endpoint, model } = config.translateApis?.ollama || {};
  if (!endpoint) throw new Error('Ollama 未配置。请在配置页面设置 OLLAMA_ENDPOINT 环境变量或翻译引擎配置。');
  const baseUrl = endpoint.replace(/\/$/, '');
  const modelName = model || 'qwen3:1.7b';

  // 先测试 Ollama 服务是否可达
  let serverOk = false;
  try {
    const testRes = await proxyFetch(baseUrl, { method: 'GET' });
    serverOk = testRes.ok;
  } catch (e) {
    throw new Error(`无法连接到 Ollama 服务（${baseUrl}）。请确保 Ollama 已在运行。错误：${e.message}`);
  }
  if (!serverOk) {
    throw new Error(`Ollama 服务返回错误（${baseUrl}）。请检查 Ollama 是否正常运行。`);
  }

  const { PROMPTS } = await import('../llm/prompts.js');
  const defaultPrompt = PROMPTS.llmTranslate;
  const prompt = defaultPrompt({ langFrom: from || 'en', langTo: to || 'zh', text, context: '' });

  const res = await proxyFetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: modelName,
      messages: [{ role: 'user', content: prompt }],
      stream: false,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = data?.error?.message || data?.error || JSON.stringify(data).slice(0, 200);
    throw new Error(`Ollama API 错误 (${res.status})：${errMsg}`);
  }

  const raw = data?.message?.content || '';
  if (!raw) throw new Error('Ollama 返回了空响应。请检查模型名称是否正确（当前模型：' + modelName + '）。');
  return cleanLLMTranslation(raw);
}

// ===== LLM 翻译输出清洗 =====
// 策略：1. 优先解析 JSON；2. 去掉思考过程；3. 去掉 markdown 标题/套话
function cleanLLMTranslation(raw) {
  if (!raw) return '';
  let text = String(raw);
  // 1. 优先尝试提取 JSON 中的 translation 字段
  try {
    // 找到第一个 { ... } 块
    const m = text.match(/\{[\s\S]*\}/);
    if (m) {
      const json = JSON.parse(m[0]);
      if (typeof json.translation === 'string' && json.translation.trim()) return json.translation.trim();
      if (typeof json.result === 'string' && json.result.trim()) return json.result.trim();
      if (typeof json.text === 'string' && json.text.trim()) return json.text.trim();
    }
  } catch {}
  // 2. 去除 <think>...</think> 思考过程
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, '');
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, '');
  // 3. 去除 markdown 标题行
  text = text.replace(/^#{1,6}\s*思考.*$/gim, '');
  text = text.replace(/^#{1,6}\s*分析.*$/gim, '');
  text = text.replace(/^#{1,6}\s*说明.*$/gim, '');
  text = text.replace(/^#{1,6}\s*Translation.*$/gim, '');
  text = text.replace(/^#{1,6}\s*译文.*$/gim, '');
  // 4. 去除套话/引导语
  text = text.replace(/^(以下|下面是|翻译如下|here is the translation|the translation is|translation:?).*$/gim, '');
  // 5. 去除代码块
  text = text.replace(/```[\s\S]*?```/gs, '');
  // 6. 去除 markdown 残留标题
  text = text.replace(/^#+\s*/gm, '');
  // 7. 取最长非空行（兜底）
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length > 1) {
    text = lines.reduce((a, b) => a.length >= b.length ? a : b, '');
  } else {
    text = lines.join(' ').trim();
  }
  return text;
}

// ===== 动态 LLM 翻译 provider =====
// Iterates all enabled & configured LLM providers in order (fallback chain)
async function callLLMTranslate(text, from, to, context = '') {
  const activeLLMs = llmProviders
    .filter(p => p.enabled && p.configured)
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));

  if (!activeLLMs.length) {
    // Fallback: try legacy chatgpt config
    const { apikey, endpoint, model } = config.translateApis?.chatgpt || {};
    if (!apikey) throw new Error('LLM translate provider not configured');
    const provider = { id: 'chatgpt-fallback', name: 'ChatGPT', apiKey: apikey, baseUrl: endpoint || 'https://api.openai.com/v1', model: model || 'gpt-4o-mini', prompt: '' };
    return await _callSingleLLM(provider, text, from, to, context);
  }

  const errors = [];
  for (const provider of activeLLMs) {
    try {
      return await _callSingleLLM({
        id: provider.id,
        name: provider.name,
        apiKey: provider.apiKey,
        baseUrl: provider.endpoint,
        model: provider.model,
        prompt: provider.prompt,
        temperature: provider.temperature,
      }, text, from, to, context);
    } catch (e) {
      errors.push(`${provider.name}: ${e.message}`);
    }
  }
  throw new Error('All LLM translate providers failed: ' + errors.slice(0, 3).join('; '));
}

async function _callSingleLLM(provider, text, from, to, context) {
  // 构造 prompt：有自定义用自定义，否则用默认
  const { PROMPTS } = await import('../llm/prompts.js');
  const defaultPrompt = PROMPTS.llmTranslate;
  const prompt = (provider.prompt?.trim && provider.prompt.trim())
    || defaultPrompt({ langFrom: from, langTo: to, text, context });

  const url = (provider.baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '') + '/chat/completions';
  const temperature = typeof provider.temperature === 'number' ? provider.temperature
    : (provider.temperature != null && provider.temperature !== '' ? Number(provider.temperature) : 0.1);
  const res = await proxyFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${provider.apiKey}` },
    body: JSON.stringify({
      model: provider.model || 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: Number.isFinite(temperature) ? temperature : 0.1,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error('LLM translate error: ' + (data?.error?.message || JSON.stringify(data)));
  const raw = data?.choices?.[0]?.message?.content || '';
  return cleanLLMTranslation(raw);
}

// ----- Gemini（兼容旧版单个 provider）-----
async function geminiTranslate(text, from, to) {
  const { apikey, endpoint } = config.translateApis?.gemini || {};
  if (!apikey) throw new Error('Gemini not configured');
  const baseUrl = (endpoint || 'https://generativelanguage.googleapis.com').replace(/\/$/, '');
  const { PROMPTS } = await import("../llm/prompts.js"); const defaultPrompt = PROMPTS.llmTranslate;
  const prompt = defaultPrompt({ langFrom: from || 'en', langTo: to || 'zh', text, context: '' });
  const res = await proxyFetch(`${baseUrl}/v1beta/models/gemini-2.0-flash:generateContent?key=${apikey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error('Gemini error: ' + JSON.stringify(data));
  return cleanLLMTranslation(data?.candidates?.[0]?.content?.parts?.[0]?.text || '');
}

// ----- ChatGPT / GPT 系列（兼容旧版单个 provider）-----
async function chatgptTranslate(text, from, to) {
  const { apikey, endpoint, model } = config.translateApis?.chatgpt || {};
  if (!apikey) throw new Error('ChatGPT not configured');
  const apiUrl = (endpoint || 'https://api.openai.com/v1') + '/chat/completions';
  const { PROMPTS } = await import("../llm/prompts.js"); const defaultPrompt = PROMPTS.llmTranslate;
  const prompt = defaultPrompt({ langFrom: from || 'en', langTo: to || 'zh', text, context: '' });
  const res = await proxyFetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apikey}` },
    body: JSON.stringify({ model: model || 'gpt-4o-mini', messages: [{ role: 'user', content: prompt }], temperature: 0.1 }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error('ChatGPT error: ' + JSON.stringify(data));
  return cleanLLMTranslation(data?.choices?.[0]?.message?.content || '');
}

// ----- Claude（复刻 claude.ts）-----
async function claudeTranslate(text, from, to) {
  const { apikey, endpoint, model, maxTokens } = config.translateApis?.claude || {};
  if (!apikey) throw new Error('Claude not configured');
  const apiUrl = (endpoint || 'https://api.anthropic.com/v1/messages');
  const { PROMPTS } = await import("../llm/prompts.js"); const defaultPrompt = PROMPTS.llmTranslate;
  const prompt = defaultPrompt({ langFrom: from || 'en', langTo: to || 'zh', text, context: '' });
  const res = await proxyFetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': apikey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: model || 'claude-sonnet-4-20250514',
      messages: [{ role: 'user', content: prompt }],
      max_tokens: maxTokens || 4000,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error('Claude error: ' + JSON.stringify(data));
  return cleanLLMTranslation(data?.content?.[0]?.text || '');
}

// ===== 对外接口 =====

export async function translateSentence(text, from = 'en', to = 'zh-CN') {
  return manager.translate(text, from, to, '');
}

export async function translateWithEngine(text, engine, from = 'en', to = 'zh-CN') {
  // [LLM] 前缀的引擎名路由到动态 LLM 翻译
  if (typeof engine === 'string' && engine.startsWith('[LLM] ')) {
    const llmName = engine.slice(6);
    const target = llmProviders.find(p => p.name === llmName);
    if (target) {
      const result = await _callSingleLLM({
        id: target.id,
        name: target.name,
        apiKey: target.apiKey,
        baseUrl: target.endpoint,
        model: target.model,
        prompt: target.prompt,
        temperature: target.temperature,
      }, text, from, to, '');
      return { source: text, target: result, engine: '[LLM] ' + llmName };
    }
    throw new Error('LLM 翻译 provider 未找到: ' + llmName);
  }
  return manager.translate(text, from, to, engine);
}

export function getEngineList() {
  return manager.listProviders();
}

export const ENGINE_NAMES = [
  'Google', '必应', 'DeepLX', '火山翻译', '腾讯TranSmart', 'CNKI', '海词', 'MyMemory', '有道网页',
  '阿里云机器翻译', '百度翻译', 'DeepL', 'Microsoft Azure', '腾讯云翻译', '火山引擎',
  '有道智云', '彩云小译', '讯飞翻译', 'NiuTrans', 'NLLB', 'OpenL', '通义千问-MT',
  'Mtranserver', 'DeepLX(Custom)', 'Ollama', 'Gemini', 'ChatGPT', 'Claude',
];
