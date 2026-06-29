const TYPE_LABEL = { cloze: '完形填空', reading: '阅读理解A', newtype: '新题型', translation: '翻译', writing: '写作', writing_a: '写作A', writing_b: '写作B', raw: '原文' };

let paper = null;
let activeSection = 0;
let activeSubtext = 0; // for reading sections
let pastedText = {}; // sectionIndex -> pasted text
let llmHistory = [];  // { title, output }
let currentHistoryIndex = -1;

async function init() {
  const id = qs('id');
  if (!id) return (document.getElementById('paper-title').textContent = '缺少 id 参数');
  const data = await api.get(`/api/papers/${encodeURIComponent(id)}`);
  if (data.error) return (document.getElementById('paper-title').textContent = '加载失败：' + data.error);
  paper = data.paper;
  document.getElementById('paper-title').textContent = paper.title || id;
  const viewUrl = paper.pdfUrl || paper.sourceUrl;
  if (viewUrl) {
    const link = document.createElement('a');
    link.href = viewUrl;
    link.target = '_blank';
    link.className = 'ml-3 text-xs text-blue-600 hover:underline';
    link.textContent = paper.pdfUrl ? '查看原卷 PDF ↗' : '查看原卷 ↗';
    document.getElementById('paper-title').appendChild(link);
  }
  reportOpen();
  renderTabs();
  renderSection();
  renderSectionNav();
  bindLLM();
  bindSelection();
  bindHistory();
  loadTranslateEngines();
}

// ── Section Nav ───────────────────────────────────────────────────────────────
function renderSectionNav() {
  const nav = document.getElementById('section-nav');
  if (!nav || !paper?.sections?.length) return;
  nav.innerHTML = paper.sections.map((s, i) =>
    `<div class="sidebar-nav-item ${i === activeSection ? 'active' : ''}" data-i="${i}">
       ${TYPE_LABEL[s.kind] || s.kind || ('分区' + (i + 1))}
     </div>`
  ).join('');
  nav.querySelectorAll('.sidebar-nav-item').forEach(item => {
    item.addEventListener('click', () => {
      activeSection = Number(item.dataset.i);
      renderSectionNav();
      renderSection();
    });
  });
}

function reportOpen() {
  api.post('/api/study-log', { paperId: paper.id, durationSec: 0 });
}

function renderTabs() {
  const root = document.getElementById('section-tabs');
  const sections = paper.sections || [];
  if (!sections.length) {
    root.innerHTML = '<span class="text-sm text-slate-400">该试卷暂无结构化分区（仅含原文文本）</span>';
    return;
  }
  root.innerHTML = sections
    .map(
      (s, i) =>
        `<button data-i="${i}" class="sec-btn px-3 py-1.5 rounded-lg text-sm ${i === activeSection ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600'}">${TYPE_LABEL[s.kind] || s.kind || '分区' + (i + 1)}</button>`
    )
    .join('');
  root.querySelectorAll('.sec-btn').forEach((b) => {
    b.addEventListener('click', () => {
      activeSection = Number(b.dataset.i);
      renderTabs();
      renderSection();
      renderSectionNav();
    });
  });
}

function currentPassage() {
  const s = paper.sections?.[activeSection];
  if (s?.kind === 'reading' && s.subtexts?.length) {
    return pastedText[activeSection + '_' + activeSubtext] || s.subtexts[activeSubtext]?.passage || '';
  }
  return pastedText[activeSection] || s?.passage || '';
}

function renderSection() {
  const s = paper.sections?.[activeSection];
  const passage = document.getElementById('passage-box');
  const qbox = document.getElementById('questions-box');
  if (!s) {
    passage.innerHTML = '<p class="text-slate-400">无内容</p>';
    qbox.innerHTML = '';
    return;
  }

  // Reading section with subtexts: render Text tabs
  if (s.kind === 'reading' && s.subtexts?.length) {
    renderReadingSection(s, passage, qbox);
    return;
  }

  // Other sections (cloze, newtype, translation, writing_a, writing_b)
  const hasText = Boolean(s.passage) || pastedText[activeSection];
  let html = `<h3 class="font-bold mb-4">${escapeHtml(s.title || TYPE_LABEL[s.kind] || '')}</h3>`;
  if (paper.isSample) html += '<div class="text-xs text-amber-600 dark:text-amber-400 mb-3">示例文章，用于演示功能。</div>';
  if (hasText) {
    html += (pastedText[activeSection] || s.passage).split(/\n+/).map(p => `<p class="passage-paragraph">${escapeHtml(p)}</p>`).join('');
  } else {
    html += `<div class="text-sm mb-3" style="color:var(--text-muted)">暂无正文。粘贴原文进行划词翻译与 AI 解析：</div>
      <textarea id="paste-area" rows="10" class="w-full rounded-lg border p-2 text-sm" style="background:var(--bg-elev);color:var(--text-primary);border-color:var(--border)" placeholder="粘贴原文..."></textarea>
      <button id="use-paste" class="btn btn-primary mt-2">使用此文本</button>`;
  }
  passage.innerHTML = html;
  if (!hasText) {
    document.getElementById('use-paste').addEventListener('click', () => {
      const t = document.getElementById('paste-area').value.trim();
      if (t) { pastedText[activeSection] = t; renderSection(); }
    });
  }
  const qs = s.questions || [];
  qbox.innerHTML = qs.length ? qs.map((q, qi) => renderQuestionCard(q, qi)).join('') : '';
  bindQuestionButtons();
}

function renderReadingSection(s, passage, qbox) {
  const subs = s.subtexts;
  // Text tabs
  let tabsHtml = '<div class="flex gap-2 mb-4 text-sm flex-wrap">';
  subs.forEach((st, i) => {
    tabsHtml += `<button data-st="${i}" class="st-btn px-3 py-1.5 rounded-lg text-xs ${i === activeSubtext ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600'}">${escapeHtml(st.title)}</button>`;
  });
  tabsHtml += '</div>';

  const sub = subs[activeSubtext];
  const subKey = activeSection + '_' + activeSubtext;
  const hasText = Boolean(sub?.passage) || pastedText[subKey];
  let html = `<h3 class="font-bold mb-3">阅读理解A · ${escapeHtml(sub?.title || '')}</h3>${tabsHtml}`;
  if (hasText) {
    html += (pastedText[subKey] || sub.passage).split(/\n+/).map(p => `<p class="passage-paragraph">${escapeHtml(p)}</p>`).join('');
  } else {
    html += `<div class="text-sm mb-3" style="color:var(--text-muted)">暂无正文。粘贴原文进行划词：</div>
      <textarea id="paste-area" rows="10" class="w-full rounded-lg border p-2 text-sm" style="background:var(--bg-elev);color:var(--text-primary);border-color:var(--border)" placeholder="粘贴原文..."></textarea>
      <button id="use-paste" class="btn btn-primary mt-2">使用此文本</button>`;
  }
  passage.innerHTML = html;

  // Bind subtext tab buttons
  passage.querySelectorAll('.st-btn').forEach(b => {
    b.addEventListener('click', () => { activeSubtext = Number(b.dataset.st); renderSection(); });
  });
  if (!hasText) {
    document.getElementById('use-paste').addEventListener('click', () => {
      const t = document.getElementById('paste-area').value.trim();
      if (t) { pastedText[subKey] = t; renderSection(); }
    });
  }

  // Questions for this subtext
  const qs = sub?.questions || [];
  qbox.innerHTML = qs.length ? qs.map((q, qi) => renderQuestionCard(q, qi)).join('') : '<p class="text-sm" style="color:var(--text-muted)">该 Text 暂无题目</p>';
  bindQuestionButtons();
}

function renderQuestionCard(q, qi) {
  const optsHtml = q.options && q.options.length
    ? `<div class="mt-2 grid grid-cols-1 gap-1 text-sm">${q.options.map((o, oi) =>
        `<div class="px-2 py-1 rounded ${q.answer && q.answer.toUpperCase() === 'ABCD'[oi] ? 'bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-200 font-medium' : ''}">${'ABCD'[oi]}. ${escapeHtml(o)}</div>`
      ).join('')}</div>` : '';
  return `<div class="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm">
    <div class="flex justify-between items-start gap-2">
      <div class="font-medium">${q.num || qi + 1}. ${escapeHtml(q.stem || '')}</div>
      <button data-q="${qi}" class="analyze-q btn btn-ghost text-xs whitespace-nowrap">解析此题</button>
    </div>
    ${optsHtml}
    ${q.answer ? `<div class="mt-2 text-xs text-slate-500">答案：${escapeHtml(q.answer)}</div>` : ''}
  </div>`;
}

function bindQuestionButtons() {
  document.querySelectorAll('.analyze-q').forEach(b => {
    b.addEventListener('click', () => analyzeQuestion(Number(b.dataset.q)));
  });
}

function bindLLM() {
  document.getElementById('analyze-passage').addEventListener('click', analyzePassage);
}

function bindHistory() {
  document.getElementById('history-prev').addEventListener('click', () => {
    if (currentHistoryIndex > 0) {
      currentHistoryIndex--;
      setOutputFromHistory();
    }
  });
  document.getElementById('history-next').addEventListener('click', () => {
    if (currentHistoryIndex < llmHistory.length - 1) {
      currentHistoryIndex++;
      setOutputFromHistory();
    }
  });
  document.getElementById('history-list').addEventListener('click', showHistoryDropdown);

  document.addEventListener('keydown', e => {
    if (e.key === 'ArrowUp' && llmHistory.length > 0 && currentHistoryIndex > 0) {
      e.preventDefault();
      currentHistoryIndex--;
      setOutputFromHistory();
    }
    if (e.key === 'ArrowDown' && llmHistory.length > 0 && currentHistoryIndex < llmHistory.length - 1) {
      e.preventDefault();
      currentHistoryIndex++;
      setOutputFromHistory();
    }
  });
}

function setOutputFromHistory() {
  const el = document.getElementById('llm-output');
  if (llmHistory.length > 0 && currentHistoryIndex >= 0) {
    el.innerHTML = renderLLM(llmHistory[currentHistoryIndex].output);
    updateHistoryUI();
  }
}

function showHistoryDropdown() {
  const dropdown = document.getElementById('history-dropdown');
  const listBtn = document.getElementById('history-list');
  if (!llmHistory.length) return;

  // 固定在 list 按钮正下方，左对齐按钮左边
  const rect = listBtn.getBoundingClientRect();
  dropdown.style.position = 'fixed';
  dropdown.style.left = rect.left + 'px';
  dropdown.style.top = (rect.bottom + 4) + 'px';
  dropdown.classList.remove('hidden');

  // 防止超出右边界
  requestAnimationFrame(() => {
    const ddRect = dropdown.getBoundingClientRect();
    if (ddRect.right > window.innerWidth - 8) {
      dropdown.style.left = Math.max(8, window.innerWidth - ddRect.width - 8) + 'px';
    }
  });

  dropdown.innerHTML = `
    <div class="flex items-center justify-between px-2 pt-1 pb-2 mb-1 border-b border-slate-200 dark:border-slate-700">
      <span class="text-xs font-semibold text-slate-600 dark:text-slate-300">历史记录 (${llmHistory.length})</span>
      <button id="history-close" class="text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 w-5 h-5 leading-none rounded-full flex items-center justify-center" title="关闭">×</button>
    </div>
    ${llmHistory.map((item, i) =>
      `<div class="px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer rounded ${i === currentHistoryIndex ? 'bg-blue-100 dark:bg-blue-900/40' : ''}" data-i="${i}">${escapeHtml(item.title || `条目${i + 1}`)}</div>`
    ).join('')}
  `;

  dropdown.querySelectorAll('div[data-i]').forEach(div => {
    div.addEventListener('click', () => {
      currentHistoryIndex = Number(div.dataset.i);
      setOutputFromHistory();
      dropdown.classList.add('hidden');
    });
  });

  const closeBtn = document.getElementById('history-close');
  if (closeBtn) closeBtn.addEventListener('click', () => dropdown.classList.add('hidden'));

  // 点击空白处关闭
  document.addEventListener('mousedown', function hideDropdown(e) {
    if (!dropdown.contains(e.target) && !listBtn.contains(e.target)) {
      dropdown.classList.add('hidden');
      document.removeEventListener('mousedown', hideDropdown);
    }
  });
}

function stripThinkContent(text) {
  if (!text) return '';
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

// 纯文本结构化高亮：先 escapeHtml 再套 <span>，避免 XSS
function highlightPlainText(escaped) {
  return escaped
    // 编号项：1. xxx / 2、 xxx / （3）xxx / (4) xxx
    .replace(/^(\s*)([1-9][0-9]*[\.、]|[(（][1-9][0-9]*[)）])\s*/gm,
             '$1<span class="llm-num">$2</span> ')
    // 中文标签：【句子】【答案】
    .replace(/(【[^】]+】)/g, '<span class="llm-tag">$1</span>')
    // 关键短语（防止误伤：词与词之间用全角空格或中文标点隔开时才匹配）
    .replace(/(参考答案|句子主干|从句与修饰|关键语法点|难词释义|解题思路|干扰项分析|题型判断|文章主旨|段落结构|核心词汇|长难句提示|正确项依据)/g,
             '<span class="llm-kw">$1</span>')
    // 残留的 ** / * 强调（吞掉 markdown 符号，转成普通强调样式）
    .replace(/\*\*([^*\n]{1,40})\*\*/g, '<span class="llm-em">$1</span>')
    .replace(/(^|[^*])\*([^*\n]{1,40})\*/g, '$1<span class="llm-em">$2</span>');
}

function updateHistoryUI() {
  const idx = document.getElementById('history-index');
  if (idx) {
    idx.textContent = llmHistory.length > 0 ? `${currentHistoryIndex + 1}/${llmHistory.length}` : '0/0';
  }
}

function setOutput(text, loading, title) {
  const el = document.getElementById('llm-output');
  if (loading) {
    el.innerHTML = '<span class="text-slate-400">思考中…（首次调用大模型可能需数秒）</span>';
    return;
  }
  if (!text) {
    el.innerHTML = '<span class="text-slate-400">（暂无内容）</span>';
    return;
  }
  const clean = stripThinkContent(text);
  el.innerHTML = renderLLM(clean);
  if (title) {
    llmHistory.push({ title, output: clean });
    currentHistoryIndex = llmHistory.length - 1;
    updateHistoryUI();
  }
}

async function analyzeQuestion(qi) {
  setOutput('', true);
  const section = paper.sections?.[activeSection];
  // 翻译section：调用独立 analyze-translation 端点
  if (section?.kind === 'translation') {
    const r = await api.post('/api/llm/analyze-translation', {
      paperId: paper.id,
      sectionIndex: activeSection,
      questionIndex: qi,
      passage: currentPassage()
    });
    setOutput(r.result || r.error || '无结果', false, r.title);
    return;
  }
  // 其他题型：qi 是当前 subtext（或 section）内的局部题号
  const r = await api.post('/api/llm/analyze-question', {
    paperId: paper.id,
    sectionIndex: activeSection,
    questionIndex: qi,
    passage: currentPassage(),
    subtextIndex: activeSubtext
  });
  setOutput(r.result || r.error || '无结果', false, r.title);
}

async function analyzePassage() {
  const passage = currentPassage();
  if (!passage) return setOutput('当前无原文。请先粘贴原文文本。', false);
  setOutput('', true);
  const r = await api.post('/api/llm/analyze-passage', { paperId: paper.id, sectionIndex: activeSection, passage });
  setOutput(r.result || r.error || '无结果', false, r.title);
}

async function analyzeSentence() {
  const sel = window.getSelection();
  const text = sel ? sel.toString().trim() : '';
  if (!text) return setOutput('请先在原文中选中一个长难句。', false);
  setOutput('', true);
  const r = await api.post('/api/llm/analyze-sentence', { sentence: text, passage: currentPassage() });
  setOutput(r.result || r.error || '无结果', false, r.title);
}

// 划词翻译（词典/翻译句子/长难句解析）
function bindSelection() {
  const popup = document.getElementById('selection-popup');
  let currentSelection = '';
  // 追踪本次 mouseup 是不是真的"新选中了文本"
  // mousedown 在外部 -> mouseup 时有选区 -> 才视为选词，菜单弹出；否则隐藏
  let mousedownInsidePopup = false;
  let mousedownInsidePassage = false;

  document.addEventListener('mousedown', e => {
    mousedownInsidePopup = popup.contains(e.target);
    mousedownInsidePassage = document.getElementById('passage-box').contains(e.target);
  });

  document.addEventListener('mouseup', e => {
    // 在 popup 内松开：保留 popup，不响应选词
    if (mousedownInsidePopup) return;
    // 鼠标在 popup 内松开：保留
    if (popup.contains(e.target)) return;

    const sel = window.getSelection();
    const text = sel ? sel.toString().trim() : '';
    if (!text) {
      popup.classList.add('hidden');
      return;
    }

    // 必须从原文区开始选
    const box = document.getElementById('passage-box');
    if (!box.contains(sel.anchorNode)) {
      popup.classList.add('hidden');
      return;
    }

    // 如果 mousedown 不在原文区（例如在空白处按下然后拖到原文），
    // 浏览器仍可能给出选区，但语义上不算"选词"。需要 sel.anchorNode 也在原文区。
    if (!box.contains(sel.focusNode)) {
      popup.classList.add('hidden');
      return;
    }

    currentSelection = text;
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();

    popup.classList.remove('hidden');
    popup.style.left = Math.min(rect.left, window.innerWidth - 260) + 'px';
    popup.style.top = (rect.bottom + window.scrollY + 6) + 'px';

    document.getElementById('popup-selected').textContent = currentSelection.slice(0, 80);
    document.getElementById('popup-result').classList.add('hidden');
    document.getElementById('popup-result').innerHTML = '';
  });

  // 点击 popup 外部才隐藏（不在 mouseup 中隐藏，避免选词时立即关掉）
  document.addEventListener('mousedown', e => {
    if (!popup.contains(e.target)) {
      // 延迟一点，确保选词的 mouseup 流程先跑完
      setTimeout(() => {
        if (!popup.classList.contains('hidden')) {
          const sel = window.getSelection();
          const text = sel ? sel.toString().trim() : '';
          if (!text) popup.classList.add('hidden');
        }
      }, 0);
    }
  });
  document.addEventListener('scroll', () => popup.classList.add('hidden'), true);

  // 词典查询
  document.getElementById('popup-dict').addEventListener('click', async () => {
    if (!currentSelection) return;
    const resultEl = document.getElementById('popup-result');
    resultEl.classList.remove('hidden');
    resultEl.innerHTML = '<span class="text-slate-400">查询中…</span>';
    try {
      const r = await api.get('/api/dict/lookup?word=' + encodeURIComponent(currentSelection));
      const trs = (r.translations || []).map(t => `<div class="mb-1"><span class="text-slate-400">${escapeHtml(t.pos || '')}</span> ${escapeHtml(t.target || '')}</div>`).join('');
      resultEl.innerHTML = trs || '无释义';
    } catch {
      resultEl.innerHTML = '查询失败';
    }
  });

  // 翻译句子（轻量级多源翻译API，参考Zotero Translator）
  document.getElementById('popup-translate').addEventListener('click', async () => {
    if (!currentSelection) return;
    const resultEl = document.getElementById('popup-result');
    resultEl.classList.remove('hidden');
    resultEl.innerHTML = '<span class="text-slate-400">翻译中…</span>';
    try {
      const engine = document.getElementById('popup-translate-engine').value;
      const url = '/api/dict/translate?text=' + encodeURIComponent(currentSelection) +
        (engine ? '&engine=' + encodeURIComponent(engine) : '');
      const r = await api.get(url);
      if (r.error) { resultEl.innerHTML = '翻译失败：' + escapeHtml(r.error); return; }
      const target = r.target || r.translatedText || '(空)';
      const via = r.engine || '自动';
      resultEl.innerHTML = `<div class="text-sm leading-relaxed">${escapeHtml(target)}</div><div class="mt-1 text-xs text-slate-400">via ${escapeHtml(via)}</div>`;
    } catch (e) {
      resultEl.innerHTML = '翻译失败：' + escapeHtml(e.message);
    }
  });

  // 长难句解析（输出到 AI 辅助面板并写入历史 list）
  document.getElementById('popup-analyze').addEventListener('click', async () => {
    if (!currentSelection) return;
    const resultEl = document.getElementById('popup-result');
    resultEl.classList.remove('hidden');
    resultEl.innerHTML = '<span class="text-slate-400">解析中…</span>';
    setOutput('', true); // 在 AI 面板显示加载中
    popup.classList.add('hidden'); // 关闭弹窗，转移注意力到 AI 面板
    try {
      const r = await api.post('/api/llm/analyze-sentence', {
        paperId: paper.id,
        sectionIndex: activeSection,
        subtextIndex: activeSubtext,
        sentence: currentSelection,
        passage: currentPassage()
      });
      // 写入 AI 面板
      setOutput(r.result || '无结果', false, r.title);
      // popup 内也展示一份摘要（便于确认）
      const summary = (r.result || '').slice(0, 200).replace(/\s+/g, ' ');
      resultEl.innerHTML = escapeHtml(summary) + (summary.length >= 200 ? '…' : '');
    } catch (e) {
      setOutput('解析失败：' + e.message, false);
      resultEl.innerHTML = '解析失败：' + escapeHtml(e.message);
    }
  });

  // 生词本
  document.getElementById('popup-wordbook').addEventListener('click', async () => {
    if (!currentSelection) return;
    const btn = document.getElementById('popup-wordbook');
    try {
      // 先查询词典获取释义
      const r = await api.get('/api/dict/lookup?word=' + encodeURIComponent(currentSelection));
      await api.post('/api/wordbook', {
        word: currentSelection,
        translation: (r.translations || []).map(t => t.target).join('；'),
        pos: (r.translations[0] || {}).pos,
        context: currentSelection
      });
      btn.textContent = '已加入';
      btn.disabled = true;
    } catch (e) {
      btn.textContent = '加入失败';
      btn.disabled = true;
    }
  });
}

// 加载翻译引擎列表到下拉选择器
async function loadTranslateEngines() {
  try {
    const r = await api.get('/api/dict/engines');
    const sel = document.getElementById('popup-translate-engine');
    if (!r.engines) return;
    r.engines.forEach(e => {
      const opt = document.createElement('option');
      opt.value = e;
      opt.textContent = e;
      sel.appendChild(opt);
    });
  } catch {
    // 引擎列表加载失败不影响主功能
  }
}

init();
