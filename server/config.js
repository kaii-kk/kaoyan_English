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
  // Legacy: kept for backward compat with translate.js individual provider functions
  // that read from config.translateApis.<id> directly
  translateApis: {
    deeplx:       { endpoint: process.env.DEEPLX_ENDPOINT || '' },
    aliyun:       { accessKeyId: process.env.ALIYUN_ACCESS_KEY_ID || '', accessKeySecret: process.env.ALIYUN_ACCESS_KEY_SECRET || '', action: process.env.ALIYUN_ACTION || '', scene: process.env.ALIYUN_SCENE || '' },
    baidu:        { appid: process.env.BAIDU_TRANSLATE_APPID || '', key: process.env.BAIDU_TRANSLATE_KEY || '' },
    deepl:        { key: process.env.DEEPL_KEY || '' },
    microsoft:    { key: process.env.MS_TRANSLATOR_KEY || '', region: process.env.MS_TRANSLATOR_REGION || '' },
    tencent:      { secretId: process.env.TENCENT_SECRET_ID || '', secretKey: process.env.TENCENT_SECRET_KEY || '', region: process.env.TENCENT_REGION || 'ap-shanghai', projectId: process.env.TENCENT_PROJECT_ID || '0' },
    huoshan:      { accessKeyId: process.env.VOLC_ACCESS_KEY_ID || '', accessKeySecret: process.env.VOLC_ACCESS_KEY_SECRET || '' },
    youdao:       { appid: process.env.YOUDAO_APPID || '', appkey: process.env.YOUDAO_APPKEY || '' },
    youdaozhiyun: { appid: process.env.YOUDAO_ZHIYUN_APPID || '', appkey: process.env.YOUDAO_ZHIYUN_APPKEY || '', vocabId: process.env.YOUDAO_ZHIYUN_VOCAB_ID || '', domain: process.env.YOUDAO_ZHIYUN_DOMAIN || 'general' },
    caiyun:       { token: process.env.CAIYUN_TOKEN || '' },
    xftrans:      { appid: process.env.XFTRANS_APPID || '', apiSecret: process.env.XFTRANS_API_SECRET || '', apiKey: process.env.XFTRANS_API_KEY || '', engine: process.env.XFTRANS_ENGINE || '' },
    niutrans:     { apikey: process.env.NIUTRANS_APIKEY || '', endpoint: process.env.NIUTRANS_ENDPOINT || '', dictNo: process.env.NIUTRANS_DICT_NO || '', memoryNo: process.env.NIUTRANS_MEMORY_NO || '' },
    nllb:         { endpoint: process.env.NLLB_ENDPOINT || '', model: process.env.NLLB_MODEL || 'nllb-api' },
    openl:        { services: process.env.OPENL_SERVICES || '', apikey: process.env.OPENL_APIKEY || '' },
    qwenmt:       { apikey: process.env.QWENMT_APIKEY || '', endpoint: process.env.QWENMT_ENDPOINT || '', model: process.env.QWENMT_MODEL || 'qwen-mt-plus', domains: process.env.QWENMT_DOMAINS || '' },
    mtranserver:  { endpoint: process.env.MTRANSERVER_ENDPOINT || '', token: process.env.MTRANSERVER_TOKEN || '', versionLabel: process.env.MTRANSERVER_VERSION_LABEL === 'true' },
    libretranslate:{ url: process.env.LIBRETRANSLATE_URL || '', key: process.env.LIBRETRANSLATE_KEY || '' },
    deeplcustom:  { endpoint: process.env.DEEPLCUSTOM_ENDPOINT || '' },
    ollama:       { endpoint: process.env.OLLAMA_ENDPOINT || 'http://localhost:11434', model: process.env.OLLAMA_MODEL || 'qwen3:1.7b' },
    gemini:       { apikey: process.env.GEMINI_API_KEY || '', endpoint: process.env.GEMINI_ENDPOINT || '' },
    chatgpt:      { apikey: process.env.CHATGPT_API_KEY || '', endpoint: process.env.CHATGPT_ENDPOINT || '', model: process.env.CHATGPT_MODEL || 'gpt-4o-mini' },
    claude:       { apikey: process.env.CLAUDE_API_KEY || '', endpoint: process.env.CLAUDE_ENDPOINT || '', model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514', maxTokens: process.env.CLAUDE_MAX_TOKENS ? parseInt(process.env.CLAUDE_MAX_TOKENS) : 4000 },
    proxy:        { url: process.env.HTTPS_PROXY || process.env.https_proxy || '' },
    enabled: {},
  },
};

// ═══════════════════════════════════════════════════════════
// Provider Metadata Registry — single source of truth
// ═══════════════════════════════════════════════════════════

// Each provider's configFields determine "configured" status:
// if ANY configFields value is non-empty, configured = true.
export const TRANSLATE_PROVIDER_META = [
  // Keyless — always configured, but NOT auto-enabled (user must manually activate)
  { id: 'google',      name: 'Google',           needKey: false, configFields: [] },
  { id: 'bing',        name: '必应',             needKey: false, configFields: [] },
  { id: 'deeplx',      name: 'DeepLX',           needKey: false, configFields: ['endpoint'] },
  { id: 'volcengine',  name: '火山翻译',         needKey: false, configFields: [] },
  { id: 'transmart',   name: '腾讯TranSmart',    needKey: false, configFields: [] },
  { id: 'cnki',        name: 'CNKI',             needKey: false, configFields: [] },
  { id: 'haici',       name: '海词',             needKey: false, configFields: [] },
  { id: 'mymemory',    name: 'MyMemory',         needKey: false, configFields: [] },
  { id: 'youdao_web',  name: '有道网页',         needKey: false, configFields: [] },
  { id: 'ollama',      name: 'Ollama',           needKey: false, configFields: ['endpoint'], defaultModel: 'qwen3:1.7b' },
  // Key-required
  { id: 'aliyun',       name: '阿里云机器翻译',   needKey: true, configFields: ['accessKeyId', 'accessKeySecret'] },
  { id: 'baidu',        name: '百度翻译',         needKey: true, configFields: ['appid', 'key'] },
  { id: 'deepl',        name: 'DeepL',            needKey: true, configFields: ['key'] },
  { id: 'microsoft',    name: 'Microsoft Azure',  needKey: true, configFields: ['key'] },
  { id: 'tencent',      name: '腾讯云翻译',       needKey: true, configFields: ['secretId', 'secretKey'] },
  { id: 'huoshan',      name: '火山引擎',         needKey: true, configFields: ['accessKeyId', 'accessKeySecret'] },
  { id: 'youdao',       name: '有道翻译',         needKey: true, configFields: ['appid', 'appkey'] },
  { id: 'youdaozhiyun', name: '有道智云',         needKey: true, configFields: ['appid', 'appkey'] },
  { id: 'caiyun',       name: '彩云小译',         needKey: true, configFields: ['token'] },
  { id: 'xftrans',      name: '讯飞翻译',         needKey: true, configFields: ['appid', 'apiSecret', 'apiKey'] },
  { id: 'niutrans',     name: 'NiuTrans',         needKey: true, configFields: ['apikey'] },
  { id: 'nllb',         name: 'NLLB',             needKey: true, configFields: ['endpoint'] },
  { id: 'openl',        name: 'OpenL',            needKey: true, configFields: ['apikey'] },
  { id: 'qwenmt',       name: '通义千问-MT',      needKey: true, configFields: ['apikey'] },
  { id: 'mtranserver',  name: 'Mtranserver',      needKey: true, configFields: ['endpoint'] },
  { id: 'deeplcustom',  name: 'DeepLX(自建)',     needKey: true, configFields: ['endpoint'] },
  { id: 'libretranslate',name:'LibreTranslate',   needKey: true, configFields: ['url'] },
  { id: 'gemini',       name: 'Gemini',           needKey: true, configFields: ['apikey'] },
  { id: 'chatgpt',      name: 'ChatGPT',          needKey: true, configFields: ['apikey'] },
  { id: 'claude',       name: 'Claude',           needKey: true, configFields: ['apikey'] },
];

// ═══════════════════════════════════════════════════════════
// Runtime State
// ═══════════════════════════════════════════════════════════

// LLM providers for analysis/essay (main LLM)
let savedProviders = [];

// Unified translation providers (initially seeded from TRANSLATE_PROVIDER_META)
export let providers = [];

// LLM translation providers (user-configured LLMs for sentence translation)
export let llmProviders = [];

// User custom prompt overrides
let customPrompts = { analyzeQuestion: '', analyzePassage: '', analyzeSentence: '', decomposeEssay: '', generateEssay: '', analyzeEssay: '', extractTopicFromImage: '', extractEssayFromImage: '', essayAnalyze: '', essayModelEssay: '', essayPolish: '' };

// Global proxy URL (persisted separately from providers)
let proxyUrl = '';

// ── helpers ──

function _computeConfigured(meta, creds) {
  if (!creds || typeof creds !== 'object') return false;
  if (!meta.configFields.length) {
    // No config fields needed → always configured (true keyless like Google)
    return !meta.needKey || true;
  }
  // Has config fields — check if any is non-empty
  return meta.configFields.some(f => Boolean(creds[f]));
}

function _maskKey(key) {
  if (!key || key.length < 8) return key ? key.slice(0, 4) + '••••' : '';
  return key.slice(0, 4) + '••••' + key.slice(-4);
}

// ═══════════════════════════════════════════════════════════
// Migration + Initialization
// ═══════════════════════════════════════════════════════════

function _initProvidersFromMeta() {
  // Initialize providers from metadata, reading env vars for initial config
  providers = TRANSLATE_PROVIDER_META.map(meta => {
    const id = meta.id;
    // Read current config from translateApis memory (which has env vars loaded)
    const apiConf = config.translateApis[id] || {};
    // Ollama: apply defaults for endpoint and model
    if (id === 'ollama') {
      apiConf.endpoint = apiConf.endpoint || 'http://localhost:11434';
      apiConf.model = apiConf.model || meta.defaultModel || 'qwen3:1.7b';
    }
    const configured = _computeConfigured(meta, apiConf);
    // All providers default to disabled — user must manually activate
    const enabled = false;
    return {
      id: meta.id,
      name: meta.name,
      needKey: meta.needKey,
      configured,
      enabled,
      order: null,
      config: { ...apiConf },
    };
  });
}

function _migrateProviders(data) {
  _initProvidersFromMeta();

  // If config.json already has the new format (providers array with needKey field), deserialize directly.
  // Only treat as new format if no legacy translateApis key co-exists.
  if (Array.isArray(data.providers) && data.providers.length && !data.translateApis) {
    // Merge saved providers over defaults
    const savedMap = new Map(data.providers.map(p => [p.id, p]));
    providers = providers.map(p => {
      const saved = savedMap.get(p.id);
      if (!saved) return p;
      return {
        ...p,
        configured: saved.configured ?? p.configured,
        enabled: saved.enabled ?? p.enabled,
        order: saved.order ?? null,
        config: { ...p.config, ...(saved.config || {}) },
      };
    });
    // Add any providers in saved that aren't in our meta (e.g., custom ones)
    for (const saved of data.providers) {
      if (!providers.find(p => p.id === saved.id)) {
        providers.push({ ...saved });
      }
    }
  } else if (data.translateApis) {
    // Migrate from old format
    const oldEnabled = data.translateApis.enabled || {};
    for (const p of providers) {
      // Merge saved credentials
      const savedCreds = data.translateApis[p.id];
      if (savedCreds && typeof savedCreds === 'object') {
        p.config = { ...p.config, ...savedCreds };
        p.configured = _computeConfigured(
          TRANSLATE_PROVIDER_META.find(m => m.id === p.id) || p,
          p.config
        );
      }
      // Read enabled from old enabled map
      if (oldEnabled[p.id] === true) {
        p.enabled = true;
      }
    }
    // Compute initial order for enabled providers
    _reorderEnabled();
  }

  // Migrate LLM translate providers
  if (Array.isArray(data.llmProviders) && data.llmProviders.length) {
    llmProviders = data.llmProviders.map(p => ({
      id: p.id,
      name: p.name,
      provider: p.provider || '',
      endpoint: p.endpoint || p.baseUrl || '',
      apiKey: p.apiKey || '',
      model: p.model || '',
      temperature: p.temperature ?? 0.1,
      prompt: p.prompt || '',
      configured: !!p.apiKey,
      enabled: p.enabled === true,
      order: p.order ?? null,
    }));
    _reorderLLMEnabled();
  } else if (Array.isArray(data.translateLLMs) && data.translateLLMs.length) {
    // Migrate from old translateLLMs format
    llmProviders = data.translateLLMs.map(p => ({
      id: p.id,
      name: p.name,
      provider: '',
      endpoint: p.baseUrl || '',
      apiKey: p.apiKey || '',
      model: p.model || '',
      temperature: p.temperature ?? 0.1,
      prompt: p.prompt || '',
      configured: !!p.apiKey,
      enabled: p.isActive === true,
      order: p.isActive ? 1 : null,
    }));
    _reorderLLMEnabled();
  }

  // Load proxy
  if (data.proxy && typeof data.proxy.url === 'string') {
    proxyUrl = data.proxy.url;
    if (config.translateApis.proxy) config.translateApis.proxy.url = proxyUrl;
  } else if (data.translateApis?.proxy?.url) {
    proxyUrl = data.translateApis.proxy.url;
  }
}

function _reorderEnabled() {
  let order = 1;
  for (const p of providers) {
    if (p.enabled) {
      p.order = order++;
    } else {
      p.order = null;
    }
  }
}

function _reorderLLMEnabled() {
  let order = 1;
  for (const p of llmProviders) {
    if (p.enabled) {
      p.order = order++;
    } else {
      p.order = null;
    }
  }
}

// ═══════════════════════════════════════════════════════════
// loadOverrides — called at module init
// ═══════════════════════════════════════════════════════════

function loadOverrides() {
  let data = {};
  try {
    data = JSON.parse(fs.readFileSync(config.configFile, 'utf-8'));
  } catch {
    /* no overrides file yet */
  }

  if (data.llm) Object.assign(config.llm, data.llm);
  if (data.msTranslator) Object.assign(config.msTranslator, data.msTranslator);

  // Merge old-style translateApis into in-memory config (for translate.js compatibility)
  if (data.translateApis) {
    for (const [name, val] of Object.entries(data.translateApis)) {
      if (name === 'proxy') {
        config.translateApis.proxy = config.translateApis.proxy || {};
        Object.assign(config.translateApis.proxy, val);
      } else if (name === 'enabled') {
        config.translateApis.enabled = { ...(config.translateApis.enabled || {}), ...val };
      } else if (config.translateApis[name]) {
        Object.assign(config.translateApis[name], val);
      }
    }
  }

  // Analysis LLM multi-provider list (new key: providers_llm, legacy: providers when co-existing with translateApis)
  if (Array.isArray(data.providers_llm)) {
    savedProviders = data.providers_llm;
  } else if (Array.isArray(data.providers) && data.translateApis) {
    // Legacy: old config.json used "providers" for analysis LLM list
    savedProviders = data.providers;
  }

  // Migrate providers to new model
  _migrateProviders(data);

  // Load custom prompts
  if (data.prompts && typeof data.prompts === 'object') {
    const keys = Object.keys(customPrompts);
    for (const k of keys) {
      if (typeof data.prompts[k] === 'string') customPrompts[k] = data.prompts[k];
    }
  }

  // Seed savedProviders from env if empty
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

// ═══════════════════════════════════════════════════════════
// Public API
// ═══════════════════════════════════════════════════════════

export function saveConfig({ llm, msTranslator, translateApis, translateLLMs: translateLLMsBody, providers: providersBody, llmProviders: llmProvidersBody, proxy }) {
  let override = { llm: {}, msTranslator: {}, providers: [], llmProviders: [], proxy: {} };
  try {
    const existing = JSON.parse(fs.readFileSync(config.configFile, 'utf-8'));
    if (existing.llm) Object.assign(override.llm, existing.llm);
    if (existing.msTranslator) Object.assign(override.msTranslator, existing.msTranslator);
    if (existing.providers) override.providers = existing.providers;
    if (existing.llmProviders) override.llmProviders = existing.llmProviders;
    if (existing.proxy) override.proxy = existing.proxy;
    // Also load old format for migration
    if (existing.translateApis) override.translateApis = existing.translateApis;
  } catch {
    /* first save */
  }

  // ── Proxy ──
  if (proxy && typeof proxy.url === 'string') {
    proxyUrl = proxy.url;
    override.proxy = { url: proxyUrl };
    if (config.translateApis.proxy) config.translateApis.proxy.url = proxyUrl;
  }

  // ── Translation Providers (new format) ──
  if (Array.isArray(providersBody)) {
    for (const incoming of providersBody) {
      if (!incoming || !incoming.id) continue;
      const existing = providers.find(p => p.id === incoming.id);
      if (existing) {
        // Merge config fields only — NEVER auto-enable
        if (incoming.config && typeof incoming.config === 'object') {
          existing.config = { ...existing.config, ...incoming.config };
          // Recompute configured from config fields
          const meta = TRANSLATE_PROVIDER_META.find(m => m.id === existing.id);
          if (meta) {
            existing.configured = _computeConfigured(meta, existing.config);
          } else {
            // Unknown provider: if any config value is truthy, mark as configured
            existing.configured = Object.values(existing.config).some(v => Boolean(v));
          }
        }
        // Only update enabled if explicitly provided (NOT auto-set)
        if (typeof incoming.enabled === 'boolean') {
          existing.enabled = incoming.enabled;
        }
        // Update name if provided
        if (incoming.name) existing.name = incoming.name;
      } else {
        // New provider — add to list
        const meta = TRANSLATE_PROVIDER_META.find(m => m.id === incoming.id);
        const configured = meta
          ? _computeConfigured(meta, incoming.config || {})
          : (incoming.configured || false);
        providers.push({
          id: incoming.id,
          name: incoming.name || meta?.name || incoming.id,
          needKey: meta?.needKey ?? true,
          configured,
          enabled: incoming.enabled === true, // never auto-enable
          order: null,
          config: incoming.config || {},
        });
      }
    }
    _reorderEnabled();
  }

  // Backward compat: old translateApis format → convert to providers
  if (translateApis && !Array.isArray(providersBody)) {
    for (const [name, val] of Object.entries(translateApis)) {
      if (val === undefined || val === null) continue;
      if (name === 'enabled') {
        // Apply enabled flags to providers
        const enabledMap = val;
        for (const p of providers) {
          if (enabledMap[p.id] === true) p.enabled = true;
          else if (enabledMap[p.id] === false) p.enabled = false;
        }
        _reorderEnabled();
        continue;
      }
      if (name === 'proxy') continue; // handled separately

      const allEmpty = Object.values(val).every(v => v === undefined || v === null || v === '');
      let p = providers.find(x => x.id === name);
      if (!p) {
        // Unknown provider — add it
        const meta = TRANSLATE_PROVIDER_META.find(m => m.id === name);
        p = {
          id: name,
          name: meta?.name || name,
          needKey: meta?.needKey ?? true,
          configured: false,
          enabled: false,
          order: null,
          config: {},
        };
        providers.push(p);
      }

      if (allEmpty) {
        // Clear config
        p.config = {};
        p.configured = p.needKey ? false : true;
      } else {
        // Merge non-empty values — NEVER auto-activate
        const filtered = {};
        for (const [k, v] of Object.entries(val)) {
          if (v !== undefined && v !== null && v !== '') filtered[k] = String(v);
        }
        if (Object.keys(filtered).length > 0) {
          p.config = { ...p.config, ...filtered };
          const meta = TRANSLATE_PROVIDER_META.find(m => m.id === p.id);
          if (meta) p.configured = _computeConfigured(meta, p.config);
          else p.configured = Object.values(p.config).some(v => Boolean(v));
        }
      }

      // Also update legacy translateApis memory for translate.js compat
      if (config.translateApis[name]) {
        if (allEmpty) {
          for (const k of Object.keys(config.translateApis[name])) {
            config.translateApis[name][k] = '';
          }
        } else {
          Object.assign(config.translateApis[name], val);
        }
      }
    }
  }

  // ── LLM Translation Providers ──
  if (Array.isArray(llmProvidersBody)) {
    for (const incoming of llmProvidersBody) {
      if (!incoming || !incoming.id) continue;
      const existing = llmProviders.find(p => p.id === incoming.id);
      if (existing) {
        if (incoming.name !== undefined) existing.name = incoming.name;
        if (incoming.endpoint !== undefined) existing.endpoint = incoming.endpoint;
        if (incoming.apiKey !== undefined) {
          existing.apiKey = incoming.apiKey;
          existing.configured = !!incoming.apiKey;
        }
        if (incoming.model !== undefined) existing.model = incoming.model;
        if (incoming.temperature !== undefined) existing.temperature = incoming.temperature;
        if (incoming.prompt !== undefined) existing.prompt = incoming.prompt;
        // enabled is NOT auto-set here — use setLLMProviderEnabled instead
      } else {
        llmProviders.push({
          id: incoming.id,
          name: incoming.name || incoming.id,
          provider: incoming.provider || '',
          endpoint: incoming.endpoint || incoming.baseUrl || '',
          apiKey: incoming.apiKey || '',
          model: incoming.model || '',
          temperature: incoming.temperature ?? 0.1,
          prompt: incoming.prompt || '',
          configured: !!incoming.apiKey,
          enabled: false,
          order: null,
        });
      }
    }
  }

  // Backward compat: old translateLLMs format
  if (Array.isArray(translateLLMsBody) && !Array.isArray(llmProvidersBody)) {
    for (const p of translateLLMsBody) {
      if (!p || !p.id) continue;
      const existing = llmProviders.find(x => x.id === p.id);
      if (existing) {
        Object.assign(existing, {
          name: p.name || existing.name,
          endpoint: p.baseUrl || existing.endpoint,
          apiKey: p.apiKey || existing.apiKey,
          model: p.model || existing.model,
          temperature: p.temperature ?? existing.temperature,
          prompt: p.prompt || existing.prompt,
          configured: !!(p.apiKey || existing.apiKey),
        });
        if (p.isActive === true) {
          existing.enabled = true;
        }
      } else {
        llmProviders.push({
          id: p.id,
          name: p.name,
          provider: '',
          endpoint: p.baseUrl || '',
          apiKey: p.apiKey || '',
          model: p.model || '',
          temperature: p.temperature ?? 0.1,
          prompt: p.prompt || '',
          configured: !!p.apiKey,
          enabled: p.isActive === true,
          order: null,
        });
      }
    }
    _reorderLLMEnabled();
  }

  // ── Main LLM ──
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

    // Provider multi-config sync
    if (llm.id) {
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
      override.providers_llm = savedProviders;
      config.llm.apiKey = apiKey;
      override.llm.apiKey = apiKey;
    } else if (llm && typeof llm.apiKey === 'string' && llm.apiKey) {
      config.llm.apiKey = llm.apiKey;
      override.llm.apiKey = config.llm.apiKey;
    }
  }

  // ── MS Translator ──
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

  // ── Persist ──
  fs.mkdirSync(path.dirname(config.configFile), { recursive: true });

  const toSave = {
    llm: override.llm,
    msTranslator: override.msTranslator,
    providers,
    llmProviders,
    proxy: { url: proxyUrl },
    prompts: customPrompts,
  };
  // Also save savedProviders (analysis LLM multi-provider)
  toSave.providers_llm = savedProviders;

  fs.writeFileSync(config.configFile, JSON.stringify(toSave, null, 2), 'utf-8');
  return getConfigStatus();
}

// ── Activate / Deactivate Providers ──

export function activateProvider(id) {
  const p = providers.find(x => x.id === id);
  if (!p) throw new Error('Provider not found: ' + id);
  if (!p.configured && p.needKey) throw new Error('Provider not configured: ' + id);
  p.enabled = true;
  _reorderEnabled();
  _persistProviders();
  return getConfigStatus();
}

export function deactivateProvider(id) {
  const p = providers.find(x => x.id === id);
  if (!p) throw new Error('Provider not found: ' + id);
  p.enabled = false;
  p.order = null;
  _reorderEnabled();
  _persistProviders();
  return getConfigStatus();
}

export function setLLMProviderEnabled(id, enabled) {
  const p = llmProviders.find(x => x.id === id);
  if (!p) throw new Error('LLM provider not found: ' + id);
  if (enabled && !p.configured) throw new Error('LLM provider not configured: ' + id);
  p.enabled = !!enabled;
  _reorderLLMEnabled();
  _persistProviders();
  return getConfigStatus();
}

function _persistProviders() {
  let data = {};
  try { data = JSON.parse(fs.readFileSync(config.configFile, 'utf-8')); } catch { /* first save */ }
  data.providers = providers;
  data.llmProviders = llmProviders;
  data.proxy = { url: proxyUrl };
  data.prompts = customPrompts;
  if (savedProviders.length) data.providers_llm = savedProviders;
  fs.writeFileSync(config.configFile, JSON.stringify(data, null, 2), 'utf-8');
}

// ── LLM Provider Management (Analysis/Essay) ──

export function switchProvider(id) {
  const p = savedProviders.find(x => x.id === id);
  if (!p) throw new Error('provider not found');
  config.llm.provider = p.id;
  config.llm.baseUrl = p.baseUrl;
  config.llm.model = p.model;
  config.llm.apiKey = p.apiKey;
  _persistProviders();
  return getConfigStatus();
}

export function deleteProvider(id) {
  savedProviders = savedProviders.filter(p => p.id !== id);
  if (config.llm.provider === id) {
    if (savedProviders.length) {
      const first = savedProviders[0];
      config.llm.provider = first.id;
      config.llm.baseUrl = first.baseUrl;
      config.llm.model = first.model;
      config.llm.apiKey = first.apiKey;
      const data = (() => { try { return JSON.parse(fs.readFileSync(config.configFile, 'utf-8')); } catch { return {}; } })();
      data.llm = { provider: first.id, baseUrl: first.baseUrl, model: first.model };
      data.providers_llm = savedProviders;
      fs.writeFileSync(config.configFile, JSON.stringify(data, null, 2), 'utf-8');
    } else {
      // Deleting the last provider — reset to empty state
      config.llm.provider = '';
      config.llm.baseUrl = '';
      config.llm.model = '';
      config.llm.apiKey = '';
      _persistProviders();
    }
    return getConfigStatus();
  }
  _persistProviders();
  return getConfigStatus();
}

// ── Legacy LLM translate functions (kept for backward compat) ──

export function switchTranslateLLM(id) {
  // Legacy: now just enables the specified LLM provider
  if (!id) throw new Error('id required');
  return setLLMProviderEnabled(id, true);
}

export function deleteTranslateLLM(id) {
  if (!id) throw new Error('id is required');
  const before = llmProviders.length;
  llmProviders = llmProviders.filter(p => p.id !== id);
  if (llmProviders.length === before) {
    throw new Error('LLM provider not found: ' + id);
  }
  _reorderLLMEnabled();
  _persistProviders();
  return getConfigStatus();
}

// ── getConfigStatus ──

export function getConfigStatus() {
  // Translate providers: mask secrets
  const safeProviders = providers.map(p => {
    const meta = TRANSLATE_PROVIDER_META.find(m => m.id === p.id);
    return {
      id: p.id,
      name: p.name,
      needKey: p.needKey,
      configured: p.configured,
      enabled: p.enabled,
      order: p.order,
      configFields: meta?.configFields || [],
      config: _maskProviderConfig(p),
    };
  });

  // LLM translate providers: mask secrets
  const safeLLMProviders = llmProviders.map(p => ({
    id: p.id,
    name: p.name,
    provider: p.provider,
    endpoint: p.endpoint,
    model: p.model,
    temperature: p.temperature,
    configured: p.configured,
    enabled: p.enabled,
    order: p.order,
    hasKey: !!p.apiKey,
    keyMask: p.apiKey ? _maskKey(p.apiKey) : '',
    hasPrompt: !!p.prompt,
  }));

  // Statistics
  const activeCount = providers.filter(p => p.enabled).length;
  const configuredInactiveCount = providers.filter(p => p.configured && !p.enabled).length;
  const unconfiguredCount = providers.filter(p => !p.configured).length;

  // Legacy translateApis shape (for backward compat with older frontend)
  function _enabled(id) {
    const p = providers.find(x => x.id === id);
    return p ? p.enabled : false;
  }

  const legacyTranslateApis = {};
  for (const p of providers) {
    if (p.needKey) {
      legacyTranslateApis[p.id] = {
        hasKey: p.configured,
        enabled: p.enabled,
      };
    } else {
      legacyTranslateApis[p.id] = {
        isKeyless: true,
        enabled: p.enabled,
      };
    }
  }
  // Add extra fields for special cases
  if (legacyTranslateApis.deeplx) legacyTranslateApis.deeplx.hasEndpoint = !!providers.find(p => p.id === 'deeplx')?.config?.endpoint;
  if (legacyTranslateApis.libretranslate) legacyTranslateApis.libretranslate.hasUrl = !!providers.find(p => p.id === 'libretranslate')?.config?.url;
  legacyTranslateApis.proxy = { url: proxyUrl };

  // Legacy translateLLMs
  const legacyTranslateLLMs = llmProviders.map(p => ({
    id: p.id,
    name: p.name,
    baseUrl: p.endpoint,
    model: p.model,
    temperature: p.temperature,
    hasKey: !!p.apiKey,
    keyMask: p.apiKey ? _maskKey(p.apiKey) : '',
    isActive: p.enabled,
    hasPrompt: !!p.prompt,
  }));
  const legacyActiveLLM = llmProviders.find(p => p.enabled)?.id || '';

  return {
    llm: {
      providers: savedProviders.map(p => ({
        id: p.id,
        name: p.name,
        baseUrl: p.baseUrl,
        model: p.model,
        hasKey: !!p.apiKey,
        keyMask: p.apiKey ? _maskKey(p.apiKey) : '',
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
    // Legacy shape
    translateApis: legacyTranslateApis,
    translateLLMs: legacyTranslateLLMs,
    activeTranslateLLM: legacyActiveLLM,
    // New first-class fields
    providers: safeProviders,
    llmProviders: safeLLMProviders,
    proxy: { url: proxyUrl },
    stats: {
      active: activeCount,
      configuredInactive: configuredInactiveCount,
      unconfigured: unconfiguredCount,
    },
  };
}

function _maskProviderConfig(provider) {
  if (!provider.config || typeof provider.config !== 'object') return {};
  const masked = {};
  for (const [k, v] of Object.entries(provider.config)) {
    // Mask key-like fields
    if (/key|secret|token|password/i.test(k) && typeof v === 'string' && v.length > 0) {
      masked[k] = v.length > 8 ? v.slice(0, 4) + '••••' + v.slice(-4) : '••••';
    } else {
      masked[k] = v;
    }
  }
  // On the frontend, we also return keyMask for convenience
  const firstKey = provider.config.key || provider.config.apiKey || provider.config.apikey
    || provider.config.accessKeySecret || provider.config.secretKey || provider.config.appkey
    || provider.config.token || '';
  masked._keyMask = firstKey ? _maskKey(firstKey) : '';
  return masked;
}

// ── Misc ──

export const hasLLM = () => Boolean(config.llm.apiKey);
export const hasMsDict = () => Boolean(config.msTranslator.key);

export function savePrompts(next) {
  customPrompts = { ...customPrompts, ...next };
  let data = {};
  try { data = JSON.parse(fs.readFileSync(config.configFile, 'utf-8')); } catch { /* first save */ }
  data.prompts = customPrompts;
  fs.mkdirSync(path.dirname(config.configFile), { recursive: true });
  fs.writeFileSync(config.configFile, JSON.stringify(data, null, 2), 'utf-8');
  return { ok: true };
}

export function getCustomPrompts() {
  return customPrompts;
}
