let presets = {};
let savedProviders = [];
let activeProvider = null;
let promptDefaults = {};

async function init() {
  const pData = await api.get('/api/config/llm-presets');
  presets = pData.presets || {};
  await loadConfig();
  renderUI();
  bindEvents();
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
}

function updateKeyBadge(badgeId, hasKey) {
  const badge = document.getElementById(badgeId);
  if (hasKey) badge.classList.remove('hidden'); else badge.classList.add('hidden');
}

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
  list.innerHTML = savedProviders.map(p => renderProviderCard(p)).join('');
  list.querySelectorAll('[data-action="activate"]').forEach(b => b.addEventListener('click', () => onActivate(b.dataset.id)));
  list.querySelectorAll('[data-action="edit"]').forEach(b => b.addEventListener('click', () => onEdit(b.dataset.id)));
  list.querySelectorAll('[data-action="delete"]').forEach(b => b.addEventListener('click', () => onDelete(b.dataset.id)));
}

function renderProviderCard(p) {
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
    onProviderSelect('custom');
  }
}

function fillForm(p) {
  document.getElementById('llm-name').value = p.name;
  document.getElementById('llm-base').value = p.baseUrl;
  document.getElementById('llm-model').value = p.model;
  // 已配置 key 时用掩码占位符（不显示真实值）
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
  // 同步 model 下拉
  const preset = presets[p.id];
  applyModelSelect(preset, p.model);
}

function hideAddPanel() {
  document.getElementById('add-provider-panel').classList.add('hidden');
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
  // 选择新 provider 时默认选中该 provider 的第一个模型（或进入自定义）
  applyModelSelect(preset, preset.models[0] || '');
}

// 通用：刷新 model 下拉，附带"+ 自定义模型..."选项
// currentModel: 当前要回填的模型 id（可能不在 preset 中）
function applyModelSelect(preset, currentModel) {
  const modelSel = document.getElementById('llm-model-select');
  const modelInput = document.getElementById('llm-model');
  const hasList = preset && preset.models && preset.models.length;

  if (hasList) {
    // 在选项末尾追加"+ 自定义模型..."哨兵
    const opts = preset.models
      .map(m => `<option value="${m}">${m}</option>`)
      .join('');
    modelSel.innerHTML = opts + '<option value="__custom__">+ 自定义模型...</option>';
    // 回填：若 currentModel 在列表中，定位到它；否则切到自定义并把值同步到输入框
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
    // 自定义 provider（无预设模型列表）：只显示输入框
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
      // 切到自定义模式：显示输入框，把现有输入框值保留（用户继续编辑）
      inp.classList.remove('hidden');
      inp.focus();
    } else {
      // 选中预设模型：同步到输入框，隐藏输入框
      inp.value = sel.value;
      inp.classList.add('hidden');
    }
  });

  // 眼睛图标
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

  // 保存
  document.getElementById('save-llm').addEventListener('click', async () => {
    const baseUrl = document.getElementById('llm-base').value.trim();
    // 根据 baseUrl 匹配 provider 预设 id
    let id = 'custom';
    for (const [k, p] of Object.entries(presets)) {
      if (k !== 'custom' && p.baseUrl === baseUrl) { id = k; break; }
    }
    // 编辑模式：检测当前是否有相同 id 的已存 provider
    const existing = savedProviders.find(p => p.id === id);
    const keyInputVal = document.getElementById('llm-key').value;
    const llm = {
      id,
      name: document.getElementById('llm-name').value.trim() || id,
      provider: id,
      baseUrl,
      model: document.getElementById('llm-model').value.trim(),
    };
    if (keyInputVal) {
      // 用户输入了新 key
      llm.apiKey = keyInputVal;
    } else if (!existing || !existing.hasKey) {
      // 首次保存必须提供 key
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
}

function msg(id, text, ok) {
  const el = document.getElementById(id);
  el.textContent = text;
  el.className = 'text-xs ' + (ok ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400');
  setTimeout(() => { if (el.textContent === text) el.textContent = ''; }, 4000);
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