import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function loadEnv() {
  const envFile = path.join(__dirname, '.env');
  let text = '';
  try {
    text = fs.readFileSync(envFile, 'utf-8');
  } catch {
    return;
  }
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const [, k, vRaw] = m;
    if (process.env[k] === undefined) {
      process.env[k] = vRaw.replace(/^["']|["']$/g, '');
    }
  }
}

loadEnv();

export const config = {
  port: Number(process.env.PORT) || 8741,
  root: ROOT,
  dataDir: path.join(ROOT, 'data'),
  papersFile: path.join(ROOT, 'data', 'papers.json'),
  wordbookFile: path.join(ROOT, 'data', 'wordbook.json'),
  studylogFile: path.join(ROOT, 'data', 'studylog.json'),
  configFile: path.join(ROOT, 'data', 'config.json'),
  llm: {
    provider: 'custom',
    baseUrl: (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
    apiKey: process.env.LLM_API_KEY || '',
    model: process.env.LLM_MODEL || 'gpt-4o-mini',
  },
  msTranslator: {
    key: process.env.MS_TRANSLATOR_KEY || '',
    region: process.env.MS_TRANSLATOR_REGION || '',
    endpoint: 'https://api.cognitive.microsofttranslator.com',
  },
};

// 已配置的 Provider 列表（脱敏），从 data/config.json 加载
let savedProviders = [];

// 用户自定义的提示词模板（运行时覆盖默认）
let customPrompts = { analyzeQuestion: '', analyzePassage: '', analyzeSentence: '', decomposeEssay: '', generateEssay: '', analyzeEssay: '', extractTopicFromImage: '', extractEssayFromImage: '', essayAnalyze: '', essayModelEssay: '', essayPolish: '' };

// 启动时合并 data/config.json 覆盖项（运行时通过配置页保存的值）
function loadOverrides() {
  try {
    const data = JSON.parse(fs.readFileSync(config.configFile, 'utf-8'));
    if (data.llm) Object.assign(config.llm, data.llm);
    if (data.msTranslator) Object.assign(config.msTranslator, data.msTranslator);
    if (Array.isArray(data.providers)) savedProviders = data.providers;
    if (data.prompts && typeof data.prompts === 'object') {
      if (typeof data.prompts.analyzeQuestion === 'string') customPrompts.analyzeQuestion = data.prompts.analyzeQuestion;
      if (typeof data.prompts.analyzePassage  === 'string') customPrompts.analyzePassage  = data.prompts.analyzePassage;
      if (typeof data.prompts.analyzeSentence === 'string') customPrompts.analyzeSentence = data.prompts.analyzeSentence;
      if (typeof data.prompts.decomposeEssay === 'string') customPrompts.decomposeEssay = data.prompts.decomposeEssay;
      if (typeof data.prompts.generateEssay  === 'string') customPrompts.generateEssay  = data.prompts.generateEssay;
      if (typeof data.prompts.analyzeEssay   === 'string') customPrompts.analyzeEssay   = data.prompts.analyzeEssay;
      if (typeof data.prompts.extractTopicFromImage === 'string') customPrompts.extractTopicFromImage = data.prompts.extractTopicFromImage;
      if (typeof data.prompts.extractEssayFromImage === 'string') customPrompts.extractEssayFromImage = data.prompts.extractEssayFromImage;
      if (typeof data.prompts.essayAnalyze   === 'string') customPrompts.essayAnalyze   = data.prompts.essayAnalyze;
      if (typeof data.prompts.essayModelEssay === 'string') customPrompts.essayModelEssay = data.prompts.essayModelEssay;
      if (typeof data.prompts.essayPolish    === 'string') customPrompts.essayPolish    = data.prompts.essayPolish;
    }
  } catch {
    /* 无覆盖文件，忽略 */
  }

  // 把当前 active provider 注册为第一个（确保至少有一条记录）
  if (!savedProviders.length && config.llm.apiKey) {
    savedProviders = [{
      id: config.llm.provider,
      name: config.llm.provider,
      baseUrl: config.llm.baseUrl,
      apiKey: config.llm.apiKey,
      model: config.llm.model,
      createdAt: Date.now(),
    }];
  }
}

loadOverrides();

// 运行时保存配置：合并到 data/config.json 并即时更新内存
export function saveConfig({ llm, msTranslator }) {
  let override = { llm: {}, msTranslator: {} };
  try {
    const existing = JSON.parse(fs.readFileSync(config.configFile, 'utf-8'));
    if (existing.llm) Object.assign(override.llm, existing.llm);
    if (existing.msTranslator) Object.assign(override.msTranslator, existing.msTranslator);
  } catch {
    /* 首次保存 */
  }
  if (llm) {
    if (llm.provider !== undefined) {
      config.llm.provider = llm.provider;
      override.llm.provider = config.llm.provider;
    }
    if (llm.baseUrl !== undefined) {
      config.llm.baseUrl = String(llm.baseUrl).replace(/\/$/, '');
      override.llm.baseUrl = config.llm.baseUrl;
    }
    if (llm.model !== undefined) {
      config.llm.model = llm.model || '';
      override.llm.model = config.llm.model;
    }
  }
  if (msTranslator) {
    if (msTranslator.key !== undefined) {
      config.msTranslator.key = msTranslator.key || '';
      override.msTranslator.key = config.msTranslator.key;
    }
    if (msTranslator.region !== undefined) {
      config.msTranslator.region = msTranslator.region || '';
      override.msTranslator.region = config.msTranslator.region;
    }
  }

  // Provider 多配置管理：基于 llm.id 解析 API key 并同步 savedProviders
  // 关键修复：之前只在 llm.apiKey 存在时才更新 savedProviders，导致编辑非激活 provider
  // 时不重传 key → 沿用全局 config.llm.apiKey（上一个 active provider 的 key）→ 跨 provider 串 key
  // 现在统一以 llm.id 为锚点：请求体新输入 > 已存 key > 全局兜底
  if (llm && llm.id) {
    const existing = savedProviders.find(p => p.id === llm.id);
    const apiKey = (typeof llm.apiKey === 'string' && llm.apiKey)
      ? llm.apiKey
      : (existing?.apiKey || config.llm.apiKey || '');
    const providerData = {
      id: llm.id,
      name: llm.name || llm.id,
      baseUrl: config.llm.baseUrl,
      apiKey,
      model: config.llm.model,
      updatedAt: Date.now(),
    };
    const idx = savedProviders.findIndex(p => p.id === llm.id);
    if (idx >= 0) savedProviders[idx] = providerData;
    else savedProviders.push(providerData);
    override.providers = savedProviders;
    // 同步全局（这个 provider 现在是 active）
    config.llm.apiKey = apiKey;
    override.llm.apiKey = apiKey;
  } else if (llm && typeof llm.apiKey === 'string' && llm.apiKey) {
    // 兼容无 id 的简单保存：直接覆盖全局 key
    config.llm.apiKey = llm.apiKey;
    override.llm.apiKey = config.llm.apiKey;
  }

  fs.mkdirSync(path.dirname(config.configFile), { recursive: true });
  // 保存 LLM / 词典时，不要清空已保存的提示词覆盖
  override.prompts = customPrompts;
  fs.writeFileSync(config.configFile, JSON.stringify(override, null, 2), 'utf-8');
  return getConfigStatus();
}

// 切换 active provider（不修改 key，只切换 base/model）
export function switchProvider(id) {
  const p = savedProviders.find(x => x.id === id);
  if (!p) throw new Error('provider not found');
  config.llm.provider = p.id;
  config.llm.baseUrl = p.baseUrl;
  config.llm.model = p.model;
  config.llm.apiKey = p.apiKey;
  // 持久化 active 状态
  const data = (() => { try { return JSON.parse(fs.readFileSync(config.configFile, 'utf-8')); } catch { return {}; } })();
  data.llm = { provider: p.id, baseUrl: p.baseUrl, model: p.model };
  data.providers = savedProviders;
  if (customPrompts.analyzeQuestion || customPrompts.analyzePassage || customPrompts.analyzeSentence || customPrompts.decomposeEssay || customPrompts.generateEssay || customPrompts.analyzeEssay) {
    data.prompts = customPrompts;
  }
  fs.writeFileSync(config.configFile, JSON.stringify(data, null, 2), 'utf-8');
  return getConfigStatus();
}

// 删除已配置的 provider
export function deleteProvider(id) {
  savedProviders = savedProviders.filter(p => p.id !== id);
  const data = (() => { try { return JSON.parse(fs.readFileSync(config.configFile, 'utf-8')); } catch { return {}; } })();
  data.providers = savedProviders;
  // 如果删的是当前 active，切到第一个剩余 provider
  if (config.llm.provider === id && savedProviders.length) {
    const first = savedProviders[0];
    config.llm.provider = first.id;
    config.llm.baseUrl = first.baseUrl;
    config.llm.model = first.model;
    config.llm.apiKey = first.apiKey;
    data.llm = { provider: first.id, baseUrl: first.baseUrl, model: first.model };
  }
  if (customPrompts.analyzeQuestion || customPrompts.analyzePassage || customPrompts.analyzeSentence || customPrompts.decomposeEssay || customPrompts.generateEssay || customPrompts.analyzeEssay) {
    data.prompts = customPrompts;
  }
  fs.writeFileSync(config.configFile, JSON.stringify(data, null, 2), 'utf-8');
  return getConfigStatus();
}

// 返回脱敏后的当前配置（不暴露密钥明文）
export function getConfigStatus() {
  return {
    llm: {
      providers: savedProviders.map(p => ({
        id: p.id,
        name: p.name,
        baseUrl: p.baseUrl,
        model: p.model,
        hasKey: !!p.apiKey,
        keyMask: p.apiKey ? `${p.apiKey.slice(0, 4)}••••${p.apiKey.slice(-4)}` : '',
        updatedAt: p.updatedAt,
      })),
      activeProvider: config.llm.provider,
      baseUrl: config.llm.baseUrl,
      model: config.llm.model,
      hasKey: Boolean(config.llm.apiKey),
    },
    msTranslator: {
      region: config.msTranslator.region,
      hasKey: Boolean(config.msTranslator.key),
    },
  };
}

export const hasLLM = () => Boolean(config.llm.apiKey);
export const hasMsDict = () => Boolean(config.msTranslator.key);

// 保存用户自定义提示词（空字符串视为"使用默认"）
export function savePrompts(next) {
  customPrompts = { ...customPrompts, ...next };
  let data = {};
  try { data = JSON.parse(fs.readFileSync(config.configFile, 'utf-8')); } catch { /* 首次保存 */ }
  data.prompts = customPrompts;
  fs.mkdirSync(path.dirname(config.configFile), { recursive: true });
  fs.writeFileSync(config.configFile, JSON.stringify(data, null, 2), 'utf-8');
  return { ok: true };
}

// 提供给 LLM 路由使用：当前生效的提示词覆盖（空字符串 = 用默认）
export function getCustomPrompts() {
  return customPrompts;
}
