let presets = {};
let savedProviders = [];
let activeProvider = null;
let promptDefaults = {};
let providers = [];       // New: unified provider array
let llmProviders = [];   // New: unified LLM provider array
let testedLLMIds = new Set(); // 记录已测试通过的 LLM id（会话级）

async function init() {
  const pData = await api.get('/api/config/llm-presets');
  presets = pData.presets || {};
  await loadConfig();
  renderUI();
  bindEvents();
  bindActivationToggle();
  bindTLLMCardEvents();  // 一次性绑定，避免重复
  await loadPrompts();
  bindPromptEvents();
}

async function loadConfig() {
  const s = await api.get('/api/config');
  savedProviders = s.llm?.providers || [];
  activeProvider = s.llm?.activeProvider;

  document.getElementById('ms-region').value = s.msTranslator?.region || '';
  updateKeyBadge('ms-key-badge', s.msTranslator?.hasKey);
  renderDictStatus(s);

  // New: use providers array
  providers = s.providers || [];
  llmProviders = s.llmProviders || [];

  // Proxy
  document.getElementById('proxy-url').value = s.proxy?.url || '';

  renderProviderCards();
  await loadTranslateLLMs();
}

// ──────────────────────────────────────────
// Top Activation Bar
// ──────────────────────────────────────────

function getSortedConfiguredEngines() {
  const regular = providers.filter(p => p.configured).map(p => ({ ...p, _isLLM: false }));
  const llm = llmProviders.filter(p => p.configured).map(p => ({ ...p, _isLLM: true }));
  return [...regular, ...llm].sort((a, b) => {
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    return (a.order ?? 999) - (b.order ?? 999);
  });
}

function renderActivationList() {
  const list = document.getElementById('activation-list');
  if (!list) return;
  const engines = getSortedConfiguredEngines();
  if (!engines.length) {
    list.innerHTML = '<span class="text-xs text-slate-400 italic">暂无已配置的翻译引擎</span>';
    return;
  }
  list.innerHTML = engines.map(e => {
    const id = escapeHtml(e.id);
    const name = escapeHtml(e.name);
    const isActive = e.enabled;
    const isLLM = e._isLLM;
    const icon = isLLM ? '🤖' : '🔤';
    return `<button data-activation-toggle="${id}" data-type="${isLLM ? 'llm' : 'regular'}"
      class="activation-pill ${isActive ? 'active' : 'inactive'}">
      ${icon}<span>${name}</span>
    </button>`;
  }).join('');
}

function bindActivationToggle() {
  const list = document.getElementById('activation-list');
  if (!list) return;
  list.addEventListener('click', async e => {
    const btn = e.target.closest('[data-activation-toggle]');
    if (!btn) return;
    const id = btn.dataset.activationToggle;
    const isLLM = btn.dataset.type === 'llm';
    const currentlyActive = btn.classList.contains('active');
    const targetEnabled = !currentlyActive;
    try {
      if (isLLM) {
        await api.post(`/api/config/llm-provider/${encodeURIComponent(id)}/enabled`, { enabled: targetEnabled });
        await loadTranslateLLMs();
      } else {
        if (targetEnabled) {
          const r = await api.post(`/api/config/provider/${encodeURIComponent(id)}/activate`);
          if (r.ok) providers = r.providers || [];
        } else {
          const r = await api.post(`/api/config/provider/${encodeURIComponent(id)}/deactivate`);
          if (r.ok) providers = r.providers || [];
        }
        renderProviderCards();
      }
    } catch (err) {
      alert('操作失败：' + err.message);
    }
  });
}

function syncUI() {
  renderActivationList();
}

// ──────────────────────────────────────────
// Provider Card Rendering (three-state)
// ──────────────────────────────────────────

function renderProviderCards() {
  const grid = document.getElementById('provider-cards-grid');
  if (!grid) return;

  // Sort: keyless first, then enabled by order, then alphabetical
  const sorted = [...providers].sort((a, b) => {
    if (a.needKey !== b.needKey) return a.needKey ? 1 : -1;
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    if (a.enabled && a.order !== null && b.order !== null) return a.order - b.order;
    return a.name.localeCompare(b.name);
  });

  grid.innerHTML = sorted.map(p => renderProviderCard(p)).join('');
  bindProviderCardEvents();
  updateStats();
  syncUI();
}

function renderProviderCard(p) {
  const state = p.enabled ? 'active' : (p.configured ? 'configured' : 'unconfigured');
  const stateLabel = p.enabled ? '已激活' : (p.configured ? '已配置未激活' : '未配置');
  const stateClass = `state-badge ${state}`;
  const borderClass = state === 'active' ? 'provider-card active' : (state === 'configured' ? 'provider-card configured' : 'provider-card unconfigured');

  // Config fields for providers that need configuration
  let configFieldsHtml = '';
  if (p.configFields?.length) {
    configFieldsHtml = renderConfigFields(p);
  }

  // Action buttons
  let actionsHtml = '';
  if (p.configFields?.length) {
    // Save button (visible for providers that need config fields)
    actionsHtml += `<button data-provider-save="${p.id}" class="p-btn-save">💾 保存配置</button>`;
  }
  if (p.configured && !p.enabled) {
    actionsHtml += `<button data-provider-activate="${p.id}" class="p-btn-activate">✅ 激活</button>`;
  }
  if (p.enabled) {
    actionsHtml += `<button data-provider-deactivate="${p.id}" class="p-btn-deactivate">⏸ 取消激活</button>`;
  }

  const needKeyIcon = p.needKey ? '🔑' : '🆓';
  const orderBadge = p.enabled && p.order ? `<span class="text-[10px] text-slate-400">#${p.order}</span>` : '';

  return `<div class="${borderClass}" data-provider-id="${p.id}">
    <div class="p-header" data-provider-expand="${p.id}">
      <div class="flex items-center gap-2 min-w-0">
        <span class="text-sm">${needKeyIcon}</span>
        <span class="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(p.name)}</span>
        <span class="${stateClass}">${stateLabel}</span>
        ${orderBadge}
      </div>
      <span class="text-[10px] text-slate-400 transition-transform" data-arrow="${p.id}">▸</span>
    </div>
    <div class="p-body hidden" data-panel="${p.id}">
      ${configFieldsHtml}
      ${actionsHtml ? `<div class="p-actions">${actionsHtml}</div>` : ''}
      <span data-provider-msg="${p.id}" class="text-[11px] ml-2"></span>
    </div>
  </div>`;
}

function renderConfigFields(p) {
  // Render credential input fields based on provider config
  const config = p.config || {};
  const keyMask = config._keyMask || '';

  // Build a reasonable set of fields based on known provider patterns
  const knownFields = {
    aliyun:       ['accessKeyId', 'accessKeySecret'],
    baidu:        ['appid', 'key'],
    deepl:        ['key'],
    microsoft:    ['key', 'region'],
    tencent:      ['secretId', 'secretKey', 'region', 'projectId'],
    huoshan:      ['accessKeyId', 'accessKeySecret'],
    youdao:       ['appid', 'appkey'],
    youdaozhiyun: ['appid', 'appkey'],
    caiyun:       ['token'],
    xftrans:      ['appid', 'apiSecret', 'apiKey'],
    niutrans:     ['apikey', 'endpoint'],
    nllb:         ['endpoint'],
    openl:        ['services', 'apikey'],
    qwenmt:       ['apikey', 'endpoint', 'model'],
    mtranserver:  ['endpoint', 'token'],
    deeplcustom:  ['endpoint'],
    libretranslate: ['url', 'key'],
    gemini:       ['apikey', 'endpoint'],
    chatgpt:      ['apikey', 'endpoint', 'model'],
    claude:       ['apikey', 'endpoint', 'model'],
    deeplx:       ['endpoint'],
    ollama:       ['endpoint', 'model'],
  };

  const fields = knownFields[p.id] || Object.keys(config).filter(k => k !== '_keyMask');

  let html = '<div class="p-config-fields">';
  for (const field of fields) {
    const isSecret = /key|secret|token|password/i.test(field);
    const val = config[field] || '';
    const maskedVal = isSecret && val ? '••••••••' : val;
    html += `<div>
      <label class="text-[10px] text-slate-500 dark:text-slate-400 font-medium">${field}</label>
      <input data-provider-field="${p.id}" data-field="${field}" type="${isSecret ? 'password' : 'text'}"
        value="${escapeHtml(isSecret ? '' : val)}"
        placeholder="${isSecret && val ? '已配置（留空保持不变）' : field}"
        class="mt-0.5" />
    </div>`;
  }
  // Special: NLLB model select
  if (p.id === 'nllb') {
    html += `<div>
      <label class="text-[10px] text-slate-500 dark:text-slate-400 font-medium">model</label>
      <select data-provider-field="${p.id}" data-field="model">
        <option value="nllb-api" ${config.model === 'nllb-api' ? 'selected' : ''}>nllb-api</option>
        <option value="nllb-serve" ${config.model === 'nllb-serve' ? 'selected' : ''}>nllb-serve REST API</option>
      </select>
    </div>`;
  }
  // Special: xftrans engine select
  if (p.id === 'xftrans') {
    html += `<div>
      <label class="text-[10px] text-slate-500 dark:text-slate-400 font-medium">engine</label>
      <select data-provider-field="${p.id}" data-field="engine">
        <option value="" ${!config.engine ? 'selected' : ''}>xftrans</option>
        <option value="niutrans" ${config.engine === 'niutrans' ? 'selected' : ''}>niutrans</option>
      </select>
    </div>`;
  }
  html += '</div>';
  return html;
}

function updateStats() {
  const active = providers.filter(p => p.enabled).length;
  const configuredInactive = providers.filter(p => p.configured && !p.enabled).length;
  const unconfigured = providers.filter(p => !p.configured).length;

  const elActive = document.getElementById('stat-active');
  const elConfigured = document.getElementById('stat-configured');
  const elUnconfigured = document.getElementById('stat-unconfigured');
  if (elActive) elActive.textContent = active;
  if (elConfigured) elConfigured.textContent = configuredInactive;
  if (elUnconfigured) elUnconfigured.textContent = unconfigured;
}

function bindProviderCardEvents() {
  const grid = document.getElementById('provider-cards-grid');
  if (!grid) return;

  // Expand/collapse
  grid.addEventListener('click', e => {
    const header = e.target.closest('[data-provider-expand]');
    if (!header) return;
    const id = header.dataset.providerExpand;
    const panel = grid.querySelector(`[data-panel="${id}"]`);
    const arrow = grid.querySelector(`[data-arrow="${id}"]`);
    if (!panel) return;
    const open = !panel.classList.contains('hidden');
    panel.classList.toggle('hidden', open);
    if (arrow) arrow.textContent = open ? '▸' : '▾';
  });

  // Activate
  grid.addEventListener('click', async e => {
    const btn = e.target.closest('[data-provider-activate]');
    if (!btn) return;
    const id = btn.dataset.providerActivate;
    try {
      const r = await api.post(`/api/config/provider/${encodeURIComponent(id)}/activate`);
      if (r.ok) {
        providers = r.providers || [];
        renderProviderCards();
      }
    } catch (err) {
      alert('激活失败：' + err.message);
    }
  });

  // Deactivate
  grid.addEventListener('click', async e => {
    const btn = e.target.closest('[data-provider-deactivate]');
    if (!btn) return;
    const id = btn.dataset.providerDeactivate;
    try {
      const r = await api.post(`/api/config/provider/${encodeURIComponent(id)}/deactivate`);
      if (r.ok) {
        providers = r.providers || [];
        renderProviderCards();
      }
    } catch (err) {
      alert('取消激活失败：' + err.message);
    }
  });

  // Save config
  grid.addEventListener('click', async e => {
    const btn = e.target.closest('[data-provider-save]');
    if (!btn) return;
    const id = btn.dataset.providerSave;
    const card = grid.querySelector(`[data-provider-id="${id}"]`);
    const msgEl = card?.querySelector(`[data-provider-msg="${id}"]`);

    // Collect config fields
    const config = {};
    const fields = card?.querySelectorAll(`[data-provider-field="${id}"]`);
    if (fields) {
      for (const el of fields) {
        const fieldName = el.dataset.field;
        const val = (el.tagName === 'SELECT' ? el.value : el.value.trim());
        if (val) config[fieldName] = val;
      }
    }

    // Find provider to check existing state
    const provider = providers.find(p => p.id === id);
    if (!provider) return;

    if (msgEl) { msgEl.textContent = '保存中...'; msgEl.className = 'text-[11px] text-slate-500'; }

    const r = await api.post('/api/config', {
      providers: [{
        id,
        config,
      }],
    });

    if (r.ok) {
      providers = r.providers || [];
      renderProviderCards();
      if (msgEl) { msgEl.textContent = '✓ 已保存（需手动激活）'; msgEl.className = 'text-[11px] text-green-600'; }
    } else {
      if (msgEl) { msgEl.textContent = '✗ ' + (r.error || '失败'); msgEl.className = 'text-[11px] text-red-500'; }
    }
  });
}

// ──────────────────────────────────────────
// LLM Translate Provider Management
// ──────────────────────────────────────────

const TLLM_PRESETS = {
  gemini:      { baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.0-flash' },
  siliconflow: { baseUrl: 'https://api.siliconflow.cn/v1',                   model: 'Qwen/Qwen2.5-7B-Instruct' },
  groq:        { baseUrl: 'https://api.groq.com/openai/v1',                  model: 'llama-3.3-70b-versatile' },
  together:    { baseUrl: 'https://api.together.xyz/v1',                     model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo' },
  openrouter:  { baseUrl: 'https://openrouter.ai/api/v1',                  model: 'google/gemini-2.0-flash-exp:free' },
  ollama:      { baseUrl: 'http://localhost:11434/v1',                       model: 'llama3.2' },
  custom:      { baseUrl: 'https://api.openai.com/v1',                       model: 'gpt-4o-mini' },
};
const TLLM_NAMES = { gemini: 'Gemini', siliconflow: '硅基流动', groq: 'Groq', together: 'Together.ai', openrouter: 'OpenRouter', ollama: 'Ollama (本地)', custom: '自定义 OpenAI 兼容' };

async function loadTranslateLLMs() {
  const s = await api.get('/api/config');
  llmProviders = s.llmProviders || [];
  const list = document.getElementById('translate-llm-list');
  if (!list) return;

  if (!llmProviders.length) {
    list.innerHTML = '<div class="text-xs text-slate-400 italic px-3 py-4 text-center border border-dashed border-slate-300 dark:border-slate-600 rounded-lg">暂无 LLM 翻译引擎，下方选择预设后新建</div>';
    return;
  }

  list.innerHTML = llmProviders.map(p => tllmCard(p)).join('');
  syncUI();
}

function tllmCard(p) {
  const isEnabled = p.enabled === true;
  const tested = testedLLMIds.has(p.id);
  const needsTest = p.configured && !tested;
  const border = isEnabled
    ? 'border-violet-500/60 shadow-sm shadow-violet-200 dark:shadow-violet-900/30'
    : 'border-slate-200 dark:border-slate-700/50';
  const stateLabel = isEnabled ? '已激活' : (p.configured ? '已配置未激活' : '未配置');
  const stateClass = isEnabled ? 'state-badge active' : (p.configured ? 'state-badge configured' : 'state-badge unconfigured');
  const defaultPrompt = promptDefaults.llmTranslate?.default || '';

  return `<div data-tllm-card="${escapeHtml(p.id)}" class="bg-white dark:bg-[#162032] rounded-xl border ${border} overflow-hidden transition-all">
    <div class="flex items-center gap-2 px-4 py-3">
      <button data-tllm-expand class="flex-1 flex items-center gap-2 text-left hover:text-violet-500 transition-colors min-w-0">
        <span data-arrow class="text-slate-400 text-sm">${isEnabled ? '▾' : '▸'}</span>
        <span class="font-semibold text-sm text-slate-800 dark:text-slate-100 truncate">${escapeHtml(p.name)}</span>
        <span class="${stateClass}">${stateLabel}</span>
        ${isEnabled && p.order ? `<span class="text-[10px] text-slate-400">#${p.order}</span>` : ''}
        ${p.hasKey
          ? '<span class="shrink-0 text-[10px] text-green-500">✓ Key</span>'
          : '<span class="shrink-0 text-[10px] text-red-400">⚠ 无Key</span>'}
        ${p.hasPrompt ? '<span class="shrink-0 text-[10px] text-blue-400">自定义提示词</span>' : ''}
        ${needsTest ? '<span class="shrink-0 text-[10px] text-amber-500 font-medium">需测试</span>' : ''}
      </button>
      <div class="flex items-center gap-1.5 shrink-0">
        ${p.configured && !isEnabled ? `<button data-tllm-action="enable" data-id="${escapeHtml(p.id)}" class="text-xs px-2.5 py-1 rounded-md bg-violet-500 hover:bg-violet-600 text-white font-medium transition-colors">激活</button>` : ''}
        ${isEnabled ? `<button data-tllm-action="disable" data-id="${escapeHtml(p.id)}" class="text-xs px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors">取消激活</button>` : ''}
        <button data-tllm-action="delete" data-id="${escapeHtml(p.id)}" class="text-xs px-2.5 py-1 rounded-md text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors">删除</button>
      </div>
    </div>
    <div data-tllm-panel class="${isEnabled ? '' : 'hidden'} px-4 pb-4 pt-2 border-t border-slate-100 dark:border-slate-700/50 space-y-3 bg-slate-50/60 dark:bg-slate-900/30">
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <label class="text-[10px] text-slate-500 dark:text-slate-400 font-medium">名称</label>
          <input data-f="name" value="${escapeHtml(p.name || '')}" placeholder="如：我的 Gemini"
            class="mt-1 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 p-2 text-xs" />
        </div>
        <div>
          <label class="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Base URL</label>
          <input data-f="baseUrl" value="${escapeHtml(p.endpoint || '')}" placeholder="https://api.example.com/v1"
            class="mt-1 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 p-2 text-xs font-mono" />
        </div>
      </div>
      <div class="grid grid-cols-3 gap-3">
        <div class="md:col-span-2">
          <label class="text-[10px] text-slate-500 dark:text-slate-400 font-medium">API Key ${p.keyMask ? `<span class="text-slate-400 normal-case">（已配置：${escapeHtml(p.keyMask)}）</span>` : ''}</label>
          <input data-f="apiKey" type="password" placeholder="${p.hasKey ? '留空保持不变' : '必填'}"
            class="mt-1 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 p-2 text-xs font-mono" />
        </div>
        <div>
          <label class="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Temperature</label>
          <input data-f="temperature" type="number" step="0.1" min="0" max="2"
            value="${p.temperature ?? 0.1}"
            class="mt-1 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 p-2 text-xs font-mono" />
        </div>
      </div>
      <div>
        <label class="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Model</label>
        <input data-f="model" value="${escapeHtml(p.model || '')}" placeholder="gpt-4o-mini"
          class="mt-1 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 p-2 text-xs font-mono" />
      </div>
      <div>
        <label class="text-[10px] text-slate-500 dark:text-slate-400 font-medium">自定义提示词（留空使用默认 JSON 提示词）</label>
        ${defaultPrompt ? `<pre class="mt-1 mb-1 text-[10px] text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-800 rounded px-2 py-1.5 whitespace-pre-wrap leading-relaxed">${escapeHtml(defaultPrompt)}</pre>` : ''}
        <textarea data-f="prompt" rows="2" placeholder="留空使用上方默认提示词"
          class="mt-1 w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 p-2 text-xs font-mono leading-relaxed resize-none">${escapeHtml(p.prompt || '')}</textarea>
      </div>
      <div class="flex items-center gap-2">
        <button data-tllm-save="${escapeHtml(p.id)}" class="text-xs px-4 py-2 rounded-md bg-violet-600 hover:bg-violet-700 text-white font-medium transition-colors ${needsTest ? 'opacity-50 cursor-not-allowed' : ''}" ${needsTest ? 'disabled' : ''}>保存</button>
        <button data-tllm-test="${escapeHtml(p.id)}" class="text-xs px-4 py-2 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors">测试连通</button>
        <span data-tllm-msg class="text-[11px]"></span>
      </div>
    </div>
  </div>`;
}

function bindTLLMCardEvents() {
  const list = document.getElementById('translate-llm-list');
  if (!list) return;
  if (list.dataset.bound === '1') return; // 防止重复绑定
  list.dataset.bound = '1';

  // 单 click 委托：所有动作通过 [data-tllm-action] 分发
  list.addEventListener('click', async e => {
    // 1. 展开/收起卡片
    const expandBtn = e.target.closest('[data-tllm-expand]');
    if (expandBtn) {
      const card = expandBtn.closest('[data-tllm-card]');
      const panel = card.querySelector('[data-tllm-panel]');
      const open = !panel.classList.contains('hidden');
      panel.classList.toggle('hidden', open);
      const arrow = expandBtn.querySelector('[data-arrow]');
      if (arrow) arrow.textContent = open ? '▸' : '▾';
      return;
    }

    // 2. 激活 / 取消激活 / 删除 —— 三者都必须用 guard 防止重复点击
    const actionBtn = e.target.closest('[data-tllm-action]');
    if (!actionBtn) return;
    const action = actionBtn.dataset.tllmAction;
    const id = actionBtn.dataset.id;
    if (!action || !id) return;

    // 防重复点击：本次请求未结束前禁用按钮
    if (actionBtn.dataset.busy === '1') return;
    actionBtn.dataset.busy = '1';
    const restoreBtn = () => { actionBtn.dataset.busy = '0'; };

    try {
      if (action === 'enable') {
        await api.post(`/api/config/llm-provider/${encodeURIComponent(id)}/enabled`, { enabled: true });
        await loadTranslateLLMs();
      } else if (action === 'disable') {
        await api.post(`/api/config/llm-provider/${encodeURIComponent(id)}/enabled`, { enabled: false });
        await loadTranslateLLMs();
      } else if (action === 'delete') {
        if (!confirm('确认删除该 LLM 翻译引擎？')) { restoreBtn(); return; }
        testedLLMIds.delete(id);
        const r = await api.post('/api/config/translate-llm/delete', { id });
        if (!r.ok) {
          alert('删除失败：' + (r.error || '未知错误'));
        } else if (r.deleted === 0) {
          alert('删除未生效，请刷新页面重试');
        }
        await loadTranslateLLMs();
      }
    } catch (err) {
      alert('操作失败：' + err.message);
    } finally {
      // 如果按钮还在 DOM 中（删除/激活后被刷新替换），restoreBtn 是 no-op
      restoreBtn();
    }
  });

  // 保存
  list.addEventListener('click', async e => {
    const btn = e.target.closest('[data-tllm-save]');
    if (!btn) return;
    if (btn.dataset.busy === '1') return;
    btn.dataset.busy = '1';
    try {
      const card = btn.closest('[data-tllm-card]');
      const id = card.dataset.tllmCard;
      const name    = card.querySelector('[data-f="name"]').value.trim();
      const baseUrl = card.querySelector('[data-f="baseUrl"]').value.trim();
      const apiKey  = card.querySelector('[data-f="apiKey"]').value.trim();
      const model   = card.querySelector('[data-f="model"]').value.trim();
      const temp    = card.querySelector('[data-f="temperature"]').value;
      const prompt  = card.querySelector('[data-f="prompt"]').value.trim();
      if (!name) { alert('名称不能为空'); return; }

      const orig = llmProviders.find(x => x.id === id);
      const finalKey = apiKey || orig?.apiKey || '';
      if (!finalKey && !orig?.apiKey) { alert('请填写 API Key'); return; }

      if (orig?.configured && !testedLLMIds.has(id)) {
        alert('请先点击"测试连通"按钮，验证配置有效后再保存');
        return;
      }

      const msgEl = card.querySelector('[data-tllm-msg]');
      msgEl.textContent = '保存中...';
      msgEl.className = 'text-[11px] text-slate-500';
      const r = await api.post('/api/config', {
        llmProviders: [{ id, name, apiKey: finalKey, endpoint: baseUrl, model,
          temperature: temp === '' ? 0.1 : Number(temp), prompt }],
      });
      if (r.ok) {
        msgEl.textContent = '✓ 已保存（需手动激活）';
        msgEl.className = 'text-[11px] text-green-600';
      } else {
        msgEl.textContent = '✗ ' + (r.error || '失败');
        msgEl.className = 'text-[11px] text-red-500';
      }
      await loadTranslateLLMs();
    } finally {
      btn.dataset.busy = '0';
    }
  });

  // 测试连通
  list.addEventListener('click', async e => {
    const btn = e.target.closest('[data-tllm-test]');
    if (!btn) return;
    if (btn.dataset.busy === '1') return;
    btn.dataset.busy = '1';
    try {
      const card = btn.closest('[data-tllm-card]');
      const msgEl = card.querySelector('[data-tllm-msg]');
      const id = btn.dataset.tllmTest;
      msgEl.textContent = '测试中...';
      msgEl.className = 'text-[11px] text-slate-500';
      const r = await api.post('/api/config/test-translate-llm', { id });
      if (r.ok) {
        testedLLMIds.add(id);
        msgEl.textContent = '✓ ' + (r.reply || 'OK');
        msgEl.className = 'text-[11px] text-green-600';
        const saveBtn = card.querySelector('[data-tllm-save]');
        if (saveBtn) { saveBtn.disabled = false; saveBtn.classList.remove('opacity-50', 'cursor-not-allowed'); }
        const tag = card.querySelector('.text-amber-500');
        if (tag) tag.remove();
      } else {
        testedLLMIds.delete(id);
        msgEl.textContent = '✗ ' + (r.error || '失败');
        msgEl.className = 'text-[11px] text-red-500';
      }
    } finally {
      btn.dataset.busy = '0';
    }
  });
}

// ──────────────────────────────────────────
// Shared utilities
// ──────────────────────────────────────────

function updateKeyBadge(badgeId, hasKey) {
  const badge = document.getElementById(badgeId);
  if (badge) {
    if (hasKey) badge.classList.remove('hidden');
    else badge.classList.add('hidden');
  }
}

function msg(elId, text, ok) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.textContent = text;
  el.className = 'text-xs ' + (ok ? 'text-green-600 dark:text-green-400' : 'text-red-500 dark:text-red-400');
}

// ──────────────────────────────────────────
// LLM Provider Management (Analysis/Essay)
// ──────────────────────────────────────────

function renderUI() {
  const empty = document.getElementById('empty-state');
  const configured = document.getElementById('configured-providers');
  const list = document.getElementById('configured-list');
  if (!savedProviders.length) {
    empty.classList.remove('hidden');
    configured.classList.add('hidden');
    return;
  }
  empty.classList.add('hidden');
  configured.classList.remove('hidden');
  list.innerHTML = savedProviders.map(p => renderLLMProviderCard(p)).join('');
  list.querySelectorAll('[data-action="activate"]').forEach(b => b.addEventListener('click', () => onActivate(b.dataset.id)));
  list.querySelectorAll('[data-action="edit"]').forEach(b => b.addEventListener('click', () => onEdit(b.dataset.id)));
  list.querySelectorAll('[data-action="delete"]').forEach(b => b.addEventListener('click', () => onDelete(b.dataset.id)));
}

function renderLLMProviderCard(p) {
  const isActive = p.id === activeProvider;
  const border = isActive ? 'border-emerald-500/70 shadow-md shadow-emerald-500/10' : 'border-slate-200 dark:border-slate-700/50 hover:border-slate-300 dark:hover:border-slate-600';
  return `<div class="bg-white dark:bg-[#162032] rounded-xl p-4 border ${border} transition-all">
    <div class="flex items-start justify-between gap-3">
      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-2 mb-1">
          <h3 class="font-semibold text-slate-900 dark:text-slate-100 truncate">${escapeHtml(p.name)}</h3>
          ${isActive ? '<span class="inline-flex items-center px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold">● 使用中</span>' : ''}
          ${p.hasKey ? '<span class="inline-flex items-center px-1.5 py-0.5 rounded-md bg-green-500/15 text-green-600 dark:text-green-400 text-[10px] font-semibold">✓ Key</span>' : '<span class="inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-semibold">⚠ No Key</span>'}
        </div>
        <div class="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">${escapeHtml(p.baseUrl || '')}</div>
        <div class="text-xs text-slate-600 dark:text-slate-300 mt-1">Model: <span class="font-medium">${escapeHtml(p.model || '-')}</span></div>
      </div>
      <div class="flex items-center gap-1.5 flex-shrink-0">
        ${!isActive ? `<button data-action="activate" data-id="${escapeHtml(p.id)}" class="text-xs px-2.5 py-1.5 rounded-lg bg-blue-500 hover:bg-blue-600 text-white">启用</button>` : ''}
        <button data-action="edit" data-id="${escapeHtml(p.id)}" class="text-xs px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600">编辑</button>
        <button data-action="delete" data-id="${escapeHtml(p.id)}" class="text-xs px-2.5 py-1.5 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20">删除</button>
      </div>
    </div>
  </div>`;
}

function showAddPanel(editId) {
  document.getElementById('add-panel-title').textContent = editId ? '编辑 Provider' : '添加 Provider';
  document.getElementById('add-provider-panel').classList.remove('hidden');
  document.getElementById('cancel-edit').classList.toggle('hidden', !editId);
  renderProviderGrid();
  if (editId) {
    const p = savedProviders.find(x => x.id === editId);
    if (p) fillForm(p);
  } else {
    delete document.getElementById('llm-name').dataset.providerId;
    delete document.getElementById('llm-base').dataset.providerId;
    onProviderSelect('custom');
  }
}

function fillForm(p) {
  document.getElementById('llm-name').value = p.name;
  document.getElementById('llm-name').dataset.providerId = p.id;
  document.getElementById('llm-base').value = p.baseUrl;
  document.getElementById('llm-base').dataset.providerId = p.id;
  document.getElementById('llm-model').value = p.model;
  const keyInput = document.getElementById('llm-key');
  if (p.hasKey) {
    keyInput.value = '';
    keyInput.placeholder = p.keyMask || '已配置（输入新值覆盖）';
    keyInput.classList.add('key-configured');
    updateKeyBadge('llm-key-badge', true);
  } else {
    keyInput.value = '';
    keyInput.placeholder = '请输入 API Key';
    keyInput.classList.remove('key-configured');
    updateKeyBadge('llm-key-badge', false);
  }
  const baseInput = document.getElementById('llm-base');
  baseInput.readOnly = false;
  baseInput.classList.remove('opacity-60', 'bg-slate-50', 'dark:bg-slate-900/50');
  const preset = presets[p.id];
  applyModelSelect(preset, p.model);
}

function hideAddPanel() {
  document.getElementById('add-provider-panel').classList.add('hidden');
  delete document.getElementById('llm-name').dataset.providerId;
  delete document.getElementById('llm-base').dataset.providerId;
}

function renderProviderGrid() {
  const grid = document.getElementById('provider-grid');
  grid.innerHTML = '';
  const search = document.getElementById('provider-search').value.trim().toLowerCase();
  const activeIds = new Set(savedProviders.map(p => p.id));
  renderChip(grid, 'custom', presets.custom, search, !activeIds.size);
  for (const [key, preset] of Object.entries(presets)) {
    if (key === 'custom') continue;
    if (search && !preset.name.toLowerCase().includes(search) && !key.toLowerCase().includes(search)) continue;
    renderChip(grid, key, preset, search, activeIds.has(key));
  }
}

function renderChip(grid, key, preset, search, isSaved) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.key = key;
  btn.className = `inline-flex items-center justify-start gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all w-full bg-slate-100 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700/70 border border-transparent`;
  const initial = preset.name.charAt(0).toUpperCase();
  const initialBg = isSaved ? 'bg-green-500 text-white' : 'bg-slate-300 dark:bg-slate-600';
  btn.innerHTML = `<span class="w-5 h-5 flex-shrink-0 rounded flex items-center justify-center text-xs font-bold ${initialBg}">${initial}</span><span class="truncate">${escapeHtml(preset.name)}</span>${isSaved ? '<svg class="w-3 h-3 ml-auto text-green-500" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"/></svg>' : ''}`;
  btn.addEventListener('click', () => onProviderSelect(key));
  grid.appendChild(btn);
}

function onProviderSelect(key) {
  const preset = presets[key];
  if (!preset) return;
  delete document.getElementById('llm-name').dataset.providerId;
  delete document.getElementById('llm-base').dataset.providerId;
  document.querySelectorAll('#provider-grid button').forEach(b => {
    b.classList.remove('bg-blue-500', 'text-white', 'shadow-md');
    b.classList.add('bg-slate-100', 'dark:bg-slate-800/60', 'text-slate-700', 'dark:text-slate-300');
  });
  const sel = document.querySelector(`#provider-grid button[data-key="${key}"]`);
  if (sel) {
    sel.classList.remove('bg-slate-100', 'dark:bg-slate-800/60', 'text-slate-700', 'dark:text-slate-300');
    sel.classList.add('bg-blue-500', 'text-white', 'shadow-md');
  }
  document.getElementById('llm-name').value = preset.name;
  const baseInput = document.getElementById('llm-base');
  baseInput.value = preset.baseUrl;
  baseInput.readOnly = key !== 'custom';
  baseInput.classList.toggle('opacity-60', key !== 'custom');
  baseInput.classList.toggle('bg-slate-50', key !== 'custom');
  baseInput.classList.toggle('dark:bg-slate-900/50', key !== 'custom');
  applyModelSelect(preset, preset.models[0] || '');
}

function applyModelSelect(preset, currentModel) {
  const modelSel = document.getElementById('llm-model-select');
  const modelInput = document.getElementById('llm-model');
  const hasList = preset && preset.models && preset.models.length;

  if (hasList) {
    const opts = preset.models
      .map(m => `<option value="${m}">${m}</option>`)
      .join('');
    modelSel.innerHTML = opts + '<option value="__custom__">+ 自定义模型...</option>';
    if (preset.models.includes(currentModel)) {
      modelSel.value = currentModel;
      modelSel.classList.remove('hidden');
      modelInput.classList.add('hidden');
    } else {
      modelSel.value = '__custom__';
      modelInput.value = currentModel || '';
      modelSel.classList.remove('hidden');
      modelInput.classList.remove('hidden');
      modelInput.focus();
    }
  } else {
    modelSel.classList.add('hidden');
    modelInput.classList.remove('hidden');
    if (currentModel) modelInput.value = currentModel;
  }
}

async function onActivate(id) {
  const r = await api.post('/api/config/switch', { id });
  if (r.ok) { savedProviders = r.llm.providers; activeProvider = r.llm.activeProvider; renderUI(); }
}

function onEdit(id) { showAddPanel(id); }

async function onDelete(id) {
  if (!confirm(`删除 Provider "${id}"？`)) return;
  const r = await api.del('/api/config/provider/' + encodeURIComponent(id));
  if (r.ok) { savedProviders = r.llm.providers; activeProvider = r.llm.activeProvider; renderUI(); }
}

function renderDictStatus(s) {
  document.getElementById('dict-status').innerHTML = `
    <div class="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800/50">
      <span class="text-green-500">✓</span><span class="text-green-700 dark:text-green-400">有道词典</span>
    </div>
    <div class="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800/50">
      <span class="text-green-500">✓</span><span class="text-green-700 dark:text-green-400">FreeDict</span>
    </div>
    <div class="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800/50">
      <span class="text-green-500">✓</span><span class="text-green-700 dark:text-green-400">Google</span>
    </div>
    <div class="flex items-center gap-1.5 px-3 py-2 rounded-lg ${s.msTranslator?.hasKey ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800/50' : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700'}">
      <span class="${s.msTranslator?.hasKey ? 'text-green-500' : 'text-slate-400'}">${s.msTranslator?.hasKey ? '✓' : '○'}</span><span class="${s.msTranslator?.hasKey ? 'text-green-700 dark:text-green-400' : 'text-slate-500 dark:text-slate-400'}">微软 ${s.msTranslator?.hasKey ? '' : '(可选)'}</span>
    </div>
  `;
}

function bindEvents() {
  document.getElementById('toggle-add').addEventListener('click', () => showAddPanel(null));
  document.getElementById('hide-add').addEventListener('click', hideAddPanel);
  document.getElementById('cancel-edit').addEventListener('click', hideAddPanel);
  document.getElementById('empty-add-btn').addEventListener('click', () => showAddPanel(null));
  document.getElementById('provider-search').addEventListener('input', renderProviderGrid);
  document.getElementById('llm-model-select').addEventListener('change', () => {
    const sel = document.getElementById('llm-model-select');
    const inp = document.getElementById('llm-model');
    if (sel.value === '__custom__') {
      inp.classList.remove('hidden');
      inp.focus();
    } else {
      inp.value = sel.value;
      inp.classList.add('hidden');
    }
  });

  // Eye icon
  const toggleKey = (inputId, wrapId) => {
    const input = document.getElementById(inputId);
    const wrap = document.getElementById(wrapId);
    if (input.type === 'password') {
      input.type = 'text';
      wrap.querySelector('.eye-open').classList.add('hidden');
      wrap.querySelector('.eye-closed').classList.remove('hidden');
    } else {
      input.type = 'password';
      wrap.querySelector('.eye-open').classList.remove('hidden');
      wrap.querySelector('.eye-closed').classList.add('hidden');
    }
  };
  document.getElementById('toggle-key').addEventListener('click', () => toggleKey('llm-key', 'llm-toggle-icons'));
  document.querySelectorAll('.ms-toggle').forEach(b => b.addEventListener('click', () => toggleKey('ms-key', 'ms-toggle-icons')));

  // Save LLM Provider (Analysis/Essay)
  document.getElementById('save-llm').addEventListener('click', async () => {
    const name = document.getElementById('llm-name').value.trim();
    const baseUrl = document.getElementById('llm-base').value.trim();
    const model = document.getElementById('llm-model').value.trim();
    const keyInputVal = document.getElementById('llm-key').value;

    if (!name) { msg('llm-msg', '请填写名称', false); return; }
    if (!baseUrl) { msg('llm-msg', '请填写 Base URL', false); return; }
    if (!model) { msg('llm-msg', '请填写 Model', false); return; }

    const originalId = document.getElementById('llm-name').dataset.providerId;
    let providerId = 'custom';
    for (const [k, p] of Object.entries(presets)) {
      if (k !== 'custom' && p.baseUrl === baseUrl) { providerId = k; break; }
    }

    const existing = originalId
      ? savedProviders.find(p => p.id === originalId)
      : savedProviders.find(p => p.id === providerId);

    const finalId = existing ? existing.id : providerId;

    const llm = {
      id: finalId,
      name,
      provider: providerId,
      baseUrl,
      model,
    };
    if (keyInputVal) {
      llm.apiKey = keyInputVal;
    } else if (!existing || !existing.hasKey) {
      msg('llm-msg', '请填写 API Key', false); return;
    }
    const r = await api.post('/api/config', { llm });
    if (r.ok) {
      savedProviders = r.llm.providers; activeProvider = r.llm.activeProvider;
      document.getElementById('llm-key').value = '';
      hideAddPanel();
      renderUI();
      msg('llm-msg', '已保存', true);
    } else msg('llm-msg', r.error || '失败', false);
  });

  document.getElementById('test-llm').addEventListener('click', async () => {
    msg('llm-msg', '测试中...', true);
    const r = await api.post('/api/config/test-llm', {});
    msg('llm-msg', r.ok ? '连通成功，回复：' + r.reply : (r.error || '失败'), !!r.ok);
  });

  // Save Dictionary
  document.getElementById('save-dict').addEventListener('click', async () => {
    const msKey = document.getElementById('ms-key').value;
    const msRegion = document.getElementById('ms-region').value.trim();
    const body = {};
    if (msKey || msRegion) {
      body.msTranslator = {};
      if (msKey) body.msTranslator.key = msKey;
      if (msRegion) body.msTranslator.region = msRegion;
    }
    const r = await api.post('/api/config', body);
    if (r.ok) {
      document.getElementById('ms-key').value = '';
      updateKeyBadge('ms-key-badge', r.msTranslator?.hasKey);
      renderDictStatus(r);
      msg('dict-msg', '已保存', true);
    } else msg('dict-msg', r.error || '失败', false);
  });

  // Save Proxy
  document.getElementById('save-translate-apis').addEventListener('click', async () => {
    const proxyUrl = document.getElementById('proxy-url').value.trim();
    const r = await api.post('/api/config', { proxy: { url: proxyUrl } });
    if (r.ok) {
      msg('translate-apis-msg', '已保存', true);
    } else {
      msg('translate-apis-msg', r.error || '失败', false);
    }
  });

  // Add new LLM translate engine
  document.getElementById('add-tllm-btn')?.addEventListener('click', () => {
    const preset = document.getElementById('add-tllm-preset')?.value;
    if (!preset) { alert('请先选择 LLM 预设'); return; }
    const base = TLLM_PRESETS[preset] || TLLM_PRESETS.custom;
    const name = TLLM_NAMES[preset] || preset;
    const newId = 'tllm-' + Date.now();
    // Add to in-memory array and render
    llmProviders.push({
      id: newId,
      name,
      endpoint: base.baseUrl,
      model: base.model,
      temperature: 0.1,
      prompt: '',
      hasKey: false,
      keyMask: '',
      hasPrompt: false,
      configured: false,
      enabled: false,
      order: null,
    });
    const list = document.getElementById('translate-llm-list');
    if (!list) return;
    const placeholder = list.querySelector('.italic, .border-dashed');
    if (placeholder) placeholder.remove();
    const wrap = document.createElement('div');
    wrap.innerHTML = tllmCard(llmProviders[llmProviders.length - 1]);
    const card = list.appendChild(wrap.firstElementChild);
    const panel = card.querySelector('[data-tllm-panel]');
    panel.classList.remove('hidden');
    card.querySelector('[data-arrow]').textContent = '▾';
    card.querySelector('[data-f="apiKey"]').focus();
    // 委托监听器已绑定在 list 容器，无需再次绑定
    document.getElementById('add-tllm-preset').value = '';
  });
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ===== 提示词模板 =====

async function loadPrompts() {
  const r = await api.get('/api/config/prompts');
  const prompts = r.prompts || {};
  for (const [name, info] of Object.entries(prompts)) {
    promptDefaults[name] = info;
    const ta = document.getElementById('prompt-' + name);
    if (ta) ta.value = info.current || '';
    const defEl = document.querySelector(`[data-prompt-default="${name}"]`);
    if (defEl) defEl.textContent = info.default || '';
    const phEl = document.querySelector(`[data-prompt-placeholders="${name}"]`);
    if (phEl) {
      phEl.innerHTML = (info.placeholders || [])
        .map(p => `<span class="chip" title="${escapeHtml(p.desc)}">${'${' + p.name + '}'}</span>`)
        .join('');
    }
  }
}

function bindPromptEvents() {
  document.getElementById('save-prompts').addEventListener('click', async () => {
    const body = { prompts: {} };
    for (const name of Object.keys(promptDefaults)) {
      const ta = document.getElementById('prompt-' + name);
      if (ta) body.prompts[name] = ta.value;
    }
    const r = await api.post('/api/config/prompts', body);
    msg('prompts-msg', r.ok ? '已保存' : (r.error || '失败'), !!r.ok);
  });

  document.getElementById('reset-all-prompts').addEventListener('click', () => {
    if (!confirm('确认将所有提示词恢复为默认？未保存的修改会丢失。')) return;
    for (const name of Object.keys(promptDefaults)) {
      const ta = document.getElementById('prompt-' + name);
      if (ta) ta.value = '';
    }
  });

  document.querySelectorAll('[data-prompt-reset]').forEach(b => {
    b.addEventListener('click', () => {
      const ta = document.getElementById('prompt-' + b.dataset.promptReset);
      if (ta) ta.value = '';
    });
  });
}

init();