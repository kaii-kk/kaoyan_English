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

// 启动时合并 data/config.json 覆盖项（运行时通过配置页保存的值）
function loadOverrides() {
  try {
    const data = JSON.parse(fs.readFileSync(config.configFile, 'utf-8'));
    if (data.llm) Object.assign(config.llm, data.llm);
    if (data.msTranslator) Object.assign(config.msTranslator, data.msTranslator);
    if (Array.isArray(data.providers)) savedProviders = data.providers;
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
    if (llm.apiKey !== undefined) {
      config.llm.apiKey = llm.apiKey || '';
      override.llm.apiKey = config.llm.apiKey;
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

  // Provider 多配置管理：如果请求包含完整 provider 信息（含 apiKey），则保存到 providers 数组
  if (llm && llm.id && llm.apiKey) {
    const providerData = {
      id: llm.id,
      name: llm.name || llm.id,
      baseUrl: config.llm.baseUrl,
      apiKey: config.llm.apiKey,
      model: config.llm.model,
      updatedAt: Date.now(),
    };
    const idx = savedProviders.findIndex(p => p.id === llm.id);
    if (idx >= 0) savedProviders[idx] = providerData;
    else savedProviders.push(providerData);
    override.providers = savedProviders;
  }

  fs.mkdirSync(path.dirname(config.configFile), { recursive: true });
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
