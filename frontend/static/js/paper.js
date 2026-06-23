const TYPE_LABEL = { cloze: '完形填空', reading: '阅读理解A', newtype: '新题型', translation: '翻译', writing: '写作', writing_a: '写作A', writing_b: '写作B', raw: '原文' };

let paper = null;
let activeSection = 0;
let activeSubtext = 0; // for reading sections
let pastedText = {}; // sectionIndex -> pasted text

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
  bindLLM();
  bindSelection();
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
  let html = `<h3 class="font-bold mb-2">${escapeHtml(s.title || TYPE_LABEL[s.kind] || '')}</h3>`;
  if (paper.isSample) html += '<div class="text-xs text-amber-600 dark:text-amber-400 mb-2">示例文章，用于演示功能。</div>';
  if (hasText) {
    html += (pastedText[activeSection] || s.passage).split(/\n+/).map(p => `<p>${escapeHtml(p)}</p>`).join('');
  } else {
    html += `<div class="text-sm text-slate-500 mb-2">暂无正文。粘贴原文进行划词翻译与 AI 解析：</div>
      <textarea id="paste-area" rows="10" class="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-transparent p-2 text-sm" placeholder="粘贴原文..."></textarea>
      <button id="use-paste" class="btn btn-primary mt-2">使用此文本</button>`;
  }
  passage.innerHTML = html;
  if (!hasText) {
    document.getElementById('use-paste').addEventListener('click', () => {
      const t = document.getElementById('paste-area').value.trim();
      if (t) { pastedText[activeSection] = t; renderSection(); }
    });
  }

  // Questions (for cloze/newtype etc.)
  const qs = s.questions || [];
  qbox.innerHTML = qs.length ? qs.map((q, qi) => renderQuestionCard(q, qi)).join('') : '';
  bindQuestionButtons();
}

function renderReadingSection(s, passage, qbox) {
  const subs = s.subtexts;
  // Text tabs
  let tabsHtml = '<div class="flex gap-2 mb-3 text-sm flex-wrap">';
  subs.forEach((st, i) => {
    tabsHtml += `<button data-st="${i}" class="st-btn px-2 py-1 rounded-lg text-xs ${i === activeSubtext ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600'}">${escapeHtml(st.title)}</button>`;
  });
  tabsHtml += '</div>';

  const sub = subs[activeSubtext];
  const subKey = activeSection + '_' + activeSubtext;
  const hasText = Boolean(sub?.passage) || pastedText[subKey];
  let html = `<h3 class="font-bold mb-2">阅读理解A · ${escapeHtml(sub?.title || '')}</h3>${tabsHtml}`;
  if (hasText) {
    html += (pastedText[subKey] || sub.passage).split(/\n+/).map(p => `<p>${escapeHtml(p)}</p>`).join('');
  } else {
    html += `<div class="text-sm text-slate-500 mb-2">暂无正文。粘贴原文进行划词：</div>
      <textarea id="paste-area" rows="10" class="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-transparent p-2 text-sm" placeholder="粘贴原文..."></textarea>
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
  qbox.innerHTML = qs.length ? qs.map((q, qi) => renderQuestionCard(q, qi)).join('') : '<p class="text-slate-400 text-sm">该 Text 暂无题目</p>';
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
  document.getElementById('analyze-sentence').addEventListener('click', analyzeSentence);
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

function setOutput(text, loading) {
  const el = document.getElementById('llm-output');
  if (loading) {
    el.innerHTML = '<span class="text-slate-400">思考中…（首次调用大模型可能需数秒）</span>';
    return;
  }
  if (!text) {
    el.innerHTML = '<span class="text-slate-400">（暂无内容）</span>';
    return;
  }
  el.innerHTML = highlightPlainText(escapeHtml(text));
}

async function analyzeQuestion(qi) {
  setOutput('', true);
  // For reading sections with subtexts, compute the correct index into section.questions
  let questionIndex = qi;
  const s = paper.sections?.[activeSection];
  if (s?.kind === 'reading' && s.subtexts?.length) {
    let offset = 0;
    for (let i = 0; i < activeSubtext; i++) offset += (s.subtexts[i]?.questions?.length || 0);
    questionIndex = offset + qi;
  }
  const r = await api.post('/api/llm/analyze-question', { paperId: paper.id, sectionIndex: activeSection, questionIndex, passage: currentPassage() });
  setOutput(r.result || r.error || '无结果');
}

async function analyzePassage() {
  const passage = currentPassage();
  if (!passage) return setOutput('当前无原文。请先粘贴原文文本。', false);
  setOutput('', true);
  const r = await api.post('/api/llm/analyze-passage', { paperId: paper.id, sectionIndex: activeSection, passage });
  setOutput(r.result || r.error || '无结果');
}

async function analyzeSentence() {
  const sel = window.getSelection();
  const text = sel ? sel.toString().trim() : '';
  if (!text) return setOutput('请先在原文中选中一个长难句。', false);
  setOutput('', true);
  const r = await api.post('/api/llm/analyze-sentence', { sentence: text, passage: currentPassage() });
  setOutput(r.result || r.error || '无结果');
}

// 划词翻译
function bindSelection() {
  document.addEventListener('mouseup', () => {
    const sel = window.getSelection();
    const text = sel ? sel.toString().trim() : '';
    if (!text || text.length > 60) {
      hidePopup();
      return;
    }
    const word = text.replace(/[^A-Za-z'-]/g, '');
    if (!word || word.length < 1) return;
    if (!sel.anchorNode) return;
    const box = document.getElementById('passage-box');
    if (!box.contains(sel.anchorNode)) return;
    showPopup(word, sel);
  });
  document.addEventListener('mousedown', (e) => {
    if (!e.target.closest('#word-popup')) hidePopup();
  });
}

async function showPopup(word, sel) {
  const popup = document.getElementById('word-popup');
  const rect = sel.getRangeAt(0).getBoundingClientRect();
  popup.style.left = rect.left + window.scrollX + 'px';
  popup.style.top = rect.bottom + window.scrollY + 6 + 'px';
  popup.style.display = 'block';
  popup.innerHTML = `<div class="w-head"><span>${escapeHtml(word)}</span><span class="w-actions"><button id="add-word" class="btn btn-ghost">+生词本</button></span></div><div class="w-trs">查询中…</div>`;
  const r = await api.get('/api/dict/lookup?word=' + encodeURIComponent(word));
  const trs = (r.translations || []).map((t) => `<div><span class="w-pos">${escapeHtml(t.pos)}</span> ${escapeHtml(t.target)}</div>`).join('');
  popup.querySelector('.w-trs').innerHTML = trs || '无释义';
  const context = sel.toString();
  popup.querySelector('#add-word').addEventListener('click', () => {
    api.post('/api/wordbook', { word, translation: (r.translations || []).map((t) => t.target).join('；'), pos: (r.translations[0] || {}).pos, context });
    const btn = popup.querySelector('#add-word');
    btn.textContent = '已加入';
    btn.disabled = true;
  });
}

function hidePopup() {
  document.getElementById('word-popup').style.display = 'none';
}

init();
