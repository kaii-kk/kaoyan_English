const TYPE_LABEL = { cloze: '完形填空', reading: '阅读理解A', newtype: '新题型', translation: '翻译', writing: '写作', writing_a: '写作A', writing_b: '写作B', raw: '原文' };
const LETTERS = 'ABCDEFG'.split('');

// 翻译引擎记忆
const STORAGE_KEY_ENGINE = 'lastTranslateEngine';
function loadLastEngine() { return localStorage.getItem(STORAGE_KEY_ENGINE); }
function saveLastEngine(engine) { localStorage.setItem(STORAGE_KEY_ENGINE, engine); }

let paper = null;
let activeSection = 0;
let activeSubtext = 0; // for reading sections
let activeWritingIdx = 0; // for writing section tabs (0=Writing A, 1=Writing B)
let pastedText = {}; // sectionIndex -> pasted text
let llmHistory = [];  // { title, output }
let currentHistoryIndex = -1;
let selectionBound = false; // 防止 bindSelection 重复绑定
let answersJson = {}; // { year: { Part_B: { "41":"C", ... } } }

async function init() {
  // 加载答案数据
  try { answersJson = await api.get('/data/answers.json'); } catch {}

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
  initAIPanel();
}

// 浮动AI面板展开/收起 + 拖动功能
function initAIPanel() {
  const aiPanel = document.getElementById('ai-panel');
  const toggleBtn = document.getElementById('toggle-ai-panel');
  const toggleBtnNav = document.getElementById('toggle-ai-panel-nav');
  if (!aiPanel || !toggleBtn) return;

  // 收起状态改变时同步所有按钮图标
  const syncToggleIcon = () => {
    const collapsed = aiPanel.classList.contains('ai-panel-collapsed');
    toggleBtn.textContent = collapsed ? '▲' : '▼';
    toggleBtn.title = collapsed ? '展开' : '收起';
    if (toggleBtnNav) {
      toggleBtnNav.textContent = collapsed ? 'AI辅助面板 ▲' : 'AI辅助面板 ▼';
    }
  };

  // 防止重复绑定
  if (aiPanel.dataset.inited === '1') return;
  aiPanel.dataset.inited = '1';

  // 切换函数（面板上的按钮：折叠/展开切换）
  const togglePanel = (e) => {
    if (e) e.stopPropagation();
    if (toggleBtn.dataset.busy === '1') return;
    toggleBtn.dataset.busy = '1';
    aiPanel.classList.toggle('ai-panel-collapsed');
    syncToggleIcon();
    setTimeout(() => { toggleBtn.dataset.busy = '0'; }, 100);
  };

  // 导航栏按钮：折叠时呼出到初始位置，展开时折叠
  const togglePanelFromNav = (e) => {
    e.stopPropagation();
    if (toggleBtn.dataset.busy === '1') return;
    toggleBtn.dataset.busy = '1';
    if (aiPanel.classList.contains('ai-panel-collapsed')) {
      // 折叠状态 → 展开并恢复到初始位置
      aiPanel.style.left = '';
      aiPanel.style.top = '';
      aiPanel.style.bottom = '';
      aiPanel.style.right = '';
      aiPanel.classList.remove('ai-panel-collapsed');
    } else {
      // 展开状态 → 折叠
      aiPanel.classList.add('ai-panel-collapsed');
    }
    syncToggleIcon();
    setTimeout(() => { toggleBtn.dataset.busy = '0'; }, 100);
  };

  // 面板上的切换按钮
  toggleBtn.addEventListener('click', togglePanel);

  // 导航栏的切换按钮
  toggleBtnNav?.addEventListener('click', togglePanelFromNav);

  // 初始图标：默认展开，所以是 ▼（收起图标）
  syncToggleIcon();

  // 拖动：仅在拖动 handle（H3）上触发，按钮不受影响
  const dragHandle = aiPanel.querySelector('.ai-drag-handle');
  if (dragHandle) {
    let isDragging = false;
    let startX, startY, startLeft, startTop;

    // 双击标题切换展开/折叠
    dragHandle.addEventListener('dblclick', (e) => {
      if (e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT') return;
      aiPanel.classList.toggle('ai-panel-collapsed');
      syncToggleIcon();
    });

    dragHandle.addEventListener('mousedown', (e) => {
      // 只在 handle 自身或子元素上按下才触发
      if (!dragHandle.contains(e.target)) return;
      // 按钮上的 mousedown 不触发拖动
      if (e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT') return;
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      const rect = aiPanel.getBoundingClientRect();
      startLeft = rect.left;
      startTop = rect.top;
      e.preventDefault();
      e.stopPropagation();
    });

    document.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      // 只有移动超过2px才开始拖动，同时清除 bottom/right 定位
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
        aiPanel.style.bottom = 'auto';
        aiPanel.style.right = 'auto';
        const newLeft = Math.max(0, Math.min(window.innerWidth - aiPanel.offsetWidth - 8, startLeft + dx));
        const newTop = Math.max(0, Math.min(window.innerHeight - aiPanel.offsetHeight - 8, startTop + dy));
        aiPanel.style.left = newLeft + 'px';
        aiPanel.style.top = newTop + 'px';
      }
    });

    document.addEventListener('mouseup', () => {
      isDragging = false;
    });
  }

  // 添加8向拉伸手柄
  const handles = ['nw', 'ne', 'sw', 'se', 'n', 's', 'e', 'w'];
  handles.forEach(dir => {
    const h = document.createElement('div');
    h.className = `resize-handle ${dir}`;
    h.dataset.dir = dir;
    aiPanel.appendChild(h);
  });

  // 拉伸逻辑
  let isResizing = false, resizeDir = '', resizeStartX, resizeStartY, resizeStartW, resizeStartH, resizeStartL, resizeStartT;
  aiPanel.querySelectorAll('.resize-handle').forEach(h => {
    h.addEventListener('mousedown', e => {
      isResizing = true;
      resizeDir = h.dataset.dir;
      resizeStartX = e.clientX;
      resizeStartY = e.clientY;
      const rect = aiPanel.getBoundingClientRect();
      resizeStartW = rect.width;
      resizeStartH = rect.height;
      resizeStartL = rect.left;
      resizeStartT = rect.top;
      aiPanel.style.bottom = 'auto';
      aiPanel.style.right = 'auto';
      e.preventDefault();
      e.stopPropagation();
    });
  });

  document.addEventListener('mousemove', e => {
    if (!isResizing) return;
    const dx = e.clientX - resizeStartX;
    const dy = e.clientY - resizeStartY;
    const dir = resizeDir;
    let newW = resizeStartW, newH = resizeStartH, newL = resizeStartL, newT = resizeStartT;
    const minW = 280, minH = 200;
    if (dir.includes('e')) newW = Math.max(minW, resizeStartW + dx);
    if (dir.includes('w')) { newW = Math.max(minW, resizeStartW - dx); newL = resizeStartL + dx; }
    if (dir.includes('s')) newH = Math.max(minH, resizeStartH + dy);
    if (dir.includes('n')) { newH = Math.max(minH, resizeStartH - dy); newT = resizeStartT + dy; }
    aiPanel.style.width = newW + 'px';
    aiPanel.style.height = newH + 'px';
    aiPanel.style.left = newL + 'px';
    aiPanel.style.top = newT + 'px';
  });

  document.addEventListener('mouseup', () => { isResizing = false; });
}

// ── Section Nav ───────────────────────────────────────────────────────────────
function renderSectionNav() {
  const nav = document.getElementById('section-nav');
  if (!nav || !paper?.sections?.length) return;
  const sections = paper.sections;
  const isWritingKind = k => k === 'writing_a' || k === 'writing_b';

  const navItems = [];
  let i = 0;
  while (i < sections.length) {
    const s = sections[i];
    if (isWritingKind(s.kind) && isWritingKind(sections[i + 1]?.kind)) {
      navItems.push({ label: '写作', idx: i, isWritingGroup: true });
      i += 2;
    } else {
      navItems.push({ label: TYPE_LABEL[s.kind] || s.kind || ('分区' + (i + 1)), idx: i, isWritingGroup: false });
      i++;
    }
  }

  nav.innerHTML = navItems.map(t =>
    `<div class="sidebar-nav-item ${t.idx === activeSection ? 'active' : ''}" data-i="${t.idx}" data-wgroup="${t.isWritingGroup ? '1' : '0'}">
       ${t.label}
     </div>`
  ).join('');
  nav.querySelectorAll('.sidebar-nav-item').forEach(item => {
    item.addEventListener('click', () => {
      if (item.dataset.wgroup === '1') {
        activeSection = Number(item.dataset.i);
        activeWritingIdx = 0;
      } else {
        activeSection = Number(item.dataset.i);
      }
      renderTabs();
      renderSectionNav();
      renderSection();
      renderAnswerToggle();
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

  // 将连续排列的 writing_a + writing_b 合并为一项"写作"
  const isWritingKind = k => k === 'writing_a' || k === 'writing_b';
  const tabItems = [];
  let i = 0;
  while (i < sections.length) {
    const s = sections[i];
    if (isWritingKind(s.kind) && isWritingKind(sections[i + 1]?.kind)) {
      // 连续两个写作section，合并为一个"写作"tab
      tabItems.push({ label: '写作', idx: i, isWritingGroup: true });
      i += 2;
    } else {
      tabItems.push({ label: TYPE_LABEL[s.kind] || s.kind || ('分区' + (i + 1)), idx: i, isWritingGroup: false });
      i++;
    }
  }

  const activeIsWritingGroup = tabItems.find(t => t.idx === activeSection)?.isWritingGroup;
  root.innerHTML = tabItems
    .map(t =>
      `<button data-i="${t.idx}" data-wgroup="${t.isWritingGroup ? '1' : '0'}" class="sec-btn px-3 py-1.5 rounded-lg text-sm ${t.idx === activeSection ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600'}">${t.label}</button>`
    )
    .join('');
  root.querySelectorAll('.sec-btn').forEach((b) => {
    b.addEventListener('click', () => {
      const idx = Number(b.dataset.i);
      if (b.dataset.wgroup === '1') {
        // 写作组：重置为写作A
        activeSection = idx;
        activeWritingIdx = 0;
      } else {
        activeSection = idx;
      }
      renderTabs();
      renderSection();
      renderSectionNav();
      renderAnswerToggle();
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

  // 写作类型：显示图片（支持 Writing A / Writing B 切换）
  if (s.kind === 'writing' || s.kind === 'writing_a' || s.kind === 'writing_b') {
    const year = paper.year || paper.id?.match(/(\d{4})/)?.[1] || '';
    // 收集所有写作 section
    const writingSections = paper.sections.filter(sec => sec.kind === 'writing_a' || sec.kind === 'writing_b');
    const hasMultiple = writingSections.length > 1;

    // 确定当前显示哪个写作图片
    let currentIdx = activeWritingIdx;
    if (currentIdx >= writingSections.length) currentIdx = 0;
    const currentWriting = writingSections[currentIdx] || s;
    const currentKind = currentWriting.kind;

    // 确定图片后缀
    let imgSuffix = '-D.png';
    if (currentKind === 'writing_a') imgSuffix = '-D-1.png';
    else if (currentKind === 'writing_b') imgSuffix = '-D-2.png';
    else if (year && Number(year) <= 2004) imgSuffix = '-D.png';

    // Tabs (if multiple writing sections)
    let tabsHtml = '';
    if (hasMultiple) {
      tabsHtml = '<div class="flex gap-2 mb-4 text-sm flex-wrap">';
      writingSections.forEach((ws, i) => {
        const label = ws.kind === 'writing_a' ? '写作 A' : '写作 B';
        tabsHtml += `<button data-wi="${i}" class="wr-btn px-3 py-1.5 rounded-lg text-xs ${i === currentIdx ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600'}">${label}</button>`;
      });
      tabsHtml += '</div>';
    }

    const imgUrl = `/uploads/${year}${imgSuffix}`;
    passage.innerHTML = `<h3 class="font-bold mb-3">${escapeHtml(s.title || TYPE_LABEL[s.kind] || '')}</h3>${tabsHtml}
      <div class="text-center"><img src="${imgUrl}" alt="作文题目" class="max-w-full rounded-lg shadow-md" onclick="openLightbox(this.src)" style="cursor:pointer" /></div>`;
    qbox.innerHTML = '';

    // Bind writing tabs
    if (hasMultiple) {
      passage.querySelectorAll('.wr-btn').forEach(b => {
        b.addEventListener('click', () => { activeWritingIdx = Number(b.dataset.wi); renderSection(); });
      });
    }
    return;
  }

  // Reading section with subtexts: render Text tabs
  if (s.kind === 'reading' && s.subtexts?.length) {
    renderReadingSection(s, passage, qbox);
    return;
  }

  // Other sections (cloze, newtype, translation)
  const hasText = Boolean(s.passage) || pastedText[activeSection];
  let html = `<h3 class="font-bold mb-4">${escapeHtml(s.title || TYPE_LABEL[s.kind] || '')}</h3>`;
  if (paper.isSample) html += '<div class="text-xs text-amber-600 dark:text-amber-400 mb-3">示例文章，用于演示功能。</div>';
  if (hasText) {
    const passageText = pastedText[activeSection] || s.passage;
    // 完型/翻译：先转义文本，再标记对应位置
    const markedText = s.kind === 'cloze'
      ? markClozeBlanks(escapeHtml(passageText))
      : s.kind === 'translation'
        ? markTranslationSents(escapeHtml(passageText), s.questions || [])
        : escapeHtml(passageText);
    html += markedText.split(/\n+/).map(p => `<p class="passage-paragraph">${p}</p>`).join('');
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

  // 渲染题目内容
  if (s.kind === 'translation') {
    // 翻译题：渲染结构化解析卡片
    const year = paper.year || paper.id?.match(/(\d{4})/)?.[1] || '';
    renderTranslationAnswers(year, qbox);
    bindPassageMarkerClicks();
  } else if (s.kind === 'newtype') {
    // 新题型：使用独立HTML文件渲染
    const year = paper.year || paper.id?.match(/(\d{4})/)?.[1] || '';
    renderNewtypeHtml(year, passage, qbox);
  } else {
    // 完型：渲染题目，再在最后插入答案容器（qbox.innerHTML 必须在 renderAnswerToggle 之前）
    const qs = s.questions || [];
    qbox.innerHTML = qs.length ? qs.map((q, qi) => renderQuestionCard(q, qi, s.kind)).join('') : '';
    bindQuestionButtons();
    bindPassageMarkerClicks();
    renderAnswerToggle();
  }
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
  qbox.innerHTML = qs.length ? qs.map((q, qi) => renderQuestionCard(q, qi, 'reading')).join('') : '<p class="text-sm" style="color:var(--text-muted)">该 Text 暂无题目</p>';
  bindQuestionButtons();
  renderAnswerToggle();
}

// 完型/阅读答案高亮状态（全局）
window._paperShowAnswer = false;

function renderQuestionCard(q, qi, sectionKind) {
  const showAnswer = window._paperShowAnswer && (sectionKind === 'cloze' || sectionKind === 'reading');
  const answerLetter = q.answer ? q.answer.toUpperCase() : '';
  const optsHtml = q.options && q.options.length
    ? `<div class="mt-2 grid grid-cols-1 gap-1 text-sm">${q.options.map((o, oi) =>
        `<div class="option-item px-2 py-1 rounded ${showAnswer && answerLetter && answerLetter === LETTERS[oi] ? 'bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-200 font-medium' : ''}" data-letter="${LETTERS[oi]}">${LETTERS[oi]}. ${escapeHtml(o.replace(/^[A-G][\.\)]\s*/i, '').trim())}</div>`
      ).join('')}</div>` : '';
  return `<div class="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm question-card" data-num="${q.num || qi + 1}">
    <div class="flex justify-between items-start gap-2">
      <div class="font-medium">${q.num || qi + 1}. ${escapeHtml(q.stem || '')}</div>
      <button data-q="${qi}" class="analyze-q btn btn-ghost text-xs whitespace-nowrap">解析此题</button>
    </div>
    ${optsHtml}
    <span class="answer-letter" data-answer="${answerLetter}" style="display:none"></span>
  </div>`;
}

function bindQuestionButtons() {
  document.querySelectorAll('.analyze-q').forEach(b => {
    b.addEventListener('click', () => analyzeQuestion(Number(b.dataset.q)));
  });
}

// 完型填空：将 __1__ 等空位标记为可点击的下划线样式
function markClozeBlanks(text) {
  return text.replace(/__(\d+)__/g, (_, num) =>
    `<span class="cloze-blank" data-num="${num}" title="点击跳转第${num}题">__${num}__</span>`
  );
}

// 翻译题：将 (46) 等编号后的完整句子标记为可点击的下划线样式
// questions 参数用于无显式标记时（2024-2026），通过题干预匹配定位句子
function markTranslationSents(text, questions = []) {
  // 优先查找显式 (46) 格式
  const explicitMatches = [...text.matchAll(/\((\d+)\)\s*(.+?\.)/g)];
  if (explicitMatches.length > 0) {
    console.log('[markTranslationSents] 匹配到', explicitMatches.length, '个显式句子');
    return text.replace(/\((\d+)\)\s*(.+?\.)/g, (_, num, sentence) =>
      `<span class="trans-blank" data-num="${num}" title="点击跳转第${num}题">(${num}) ${sentence.trim()}</span>`
    );
  }

  // 无显式标记（2024-2026）：按句子分割，通过题干预匹配定位
  if (questions.length === 0) return text;

  // 按句子分隔符分割（保留分隔符在句尾）
  const sentenceRegex = /([^.,!?]*[.,!?]+)/g;
  const rawSentences = [];
  let match;
  while ((match = sentenceRegex.exec(text)) !== null) {
    rawSentences.push(match[0]);
  }

  // 对每个句子，找其对应的题目编号
  const result = rawSentences.map(sentence => {
    const cleanSentence = sentence.replace(/^[\s\n]+|[\s\n]+$/g, '');
    if (!cleanSentence.trim()) return sentence;
    // 找匹配的题目：从 stem 开头匹配（至少匹配8个字符）
    const matchQ = questions.find(q => {
      const stemStart = (q.stem || '').trim().slice(0, 20);
      return stemStart && cleanSentence.toLowerCase().includes(stemStart.toLowerCase());
    });
    if (matchQ) {
      return `<span class="trans-blank" data-num="${matchQ.num}" title="点击跳转第${matchQ.num}题">${cleanSentence}</span>`;
    }
    return sentence;
  });

  console.log('[markTranslationSents] 无显式标记，匹配到', result.filter(s => s.includes('trans-blank')).length, '个句子（通过题干预匹配）');
  return result.join('');
}

// 绑定完型填空空位和翻译题句子点击：点击跳转到对应题目并高亮
function bindPassageMarkerClicks() {
  document.querySelectorAll('.cloze-blank, .trans-blank').forEach(el => {
    el.addEventListener('click', () => {
      const num = el.dataset.num;
      // 完型填空卡片
      const clozeCard = document.querySelector(`.question-card[data-num="${num}"]`);
      if (clozeCard) {
        clozeCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
        clozeCard.classList.add('highlight-flash');
        setTimeout(() => clozeCard.classList.remove('highlight-flash'), 1500);
        return;
      }
      // 翻译题卡片：收起所有，展开目标，仅滚动右侧卡片区
      const qbox = document.getElementById('questions-box');
      if (!qbox) return;
      qbox.querySelectorAll('.trans-answer-card').forEach(c => c.classList.remove('trans-card-open'));
      const transCard = qbox.querySelector(`.trans-answer-card[data-num="${num}"]`);
      if (transCard) {
        transCard.classList.add('trans-card-open');
        // 滚动到卡片顶部（慢速丝滑）
        smoothScrollTo(transCard);
      }
    });
  });
}

// 渲染新题型（七选五/段落排序）的选项
// 七选五：options为空，选项在stem中以[A][B]...前缀区分，每个问题代表一个选项段落
function renderNewtypeQuestions(s, qbox) {
  const qs = s.questions || [];
  if (!qs.length) {
    qbox.innerHTML = '';
    return;
  }

  // 收集所有选项（从stem中提取[A]...[G]前缀的内容）
  const optionMap = {}; // { 'A': stemText, 'B': stemText, ... }
  qs.forEach(q => {
    if (q.stem) {
      const match = q.stem.match(/^\[([A-Z])\]\s*(.*)/);
      if (match) {
        optionMap[match[1]] = match[2];
      }
    }
  });

  // 检查是否是无提示排序（2023年）：passage中包含多个独立段落A. B. C...
  const isNoHintOrdering = s.passage && s.passage.includes('. ') && /^[A-Z]\.\s/.test(s.passage.split('\n\n')[0] || '');
  const year = paper.year || paper.id?.match(/(\d{4})/)?.[1] || '';
  const hasHintImage = ['2010','2011','2014','2017','2018','2019','2024','2025'].includes(year);

  // 确定渲染哪些字母（A-H for 2023, A-G for others）
  const letters = isNoHintOrdering ? 'ABCDEFGH'.split('') : LETTERS;

  // 渲染选项卡片
  let optionsHtml = '';

  // 无提示排序提示
  if (isNoHintOrdering) {
    optionsHtml += `<div class="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-3 mb-4 text-sm">
      <span class="text-amber-600 dark:text-amber-400 font-medium">📌 无提示排序</span>
      <p class="text-amber-700 dark:text-amber-300 mt-1">请根据段落内容，将正确顺序的字母填入题目。</p>
    </div>`;
  }

  // 排序题目提示图（如果有）
  if (hasHintImage && !isNoHintOrdering) {
    const hintImgUrl = `/uploads/${year}-A.png`;
    optionsHtml += `<div class="mb-4 text-center">
      <img src="${hintImgUrl}" alt="排序提示" class="max-w-full mx-auto rounded border shadow-sm" style="max-height:120px;cursor:pointer" onclick="openLightbox(this.src)" />
    </div>`;
  }

  // 渲染选项卡片
  letters.forEach(letter => {
    const text = optionMap[letter];
    if (text) {
      optionsHtml += `
        <div class="newtype-option-card selectable bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm mb-3">
          <div class="flex items-start gap-2">
            <span class="font-bold text-blue-600 dark:text-blue-400 text-lg shrink-0">${letter}</span>
            <p class="text-sm flex-1 whitespace-pre-wrap">${escapeHtml(text)}</p>
          </div>
        </div>`;
    }
  });

  // 如果没有从stem中提取到选项（可能是小标题匹配类型），用传统的options方式
  if (!optionsHtml || (optionsHtml && letters.every(l => !optionMap[l]))) {
    if (qs[0]?.options?.length) {
      optionsHtml = qs.map((q, qi) => renderQuestionCard(q, qi, 'newtype')).join('');
    }
  }

  // 追加到qbox（不覆盖已有的toggle按钮）
  qbox.insertAdjacentHTML('beforeend', optionsHtml);
}

// 解析新题型HTML文件，提取各section内容
async function parseNewtypeHtml(year) {
  try {
    const resp = await fetch(`/html-new/${year}-new.html`);
    if (!resp.ok) return null;
    const text = await resp.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(text, 'text/html');
    const container = doc.querySelector('.container');
    if (!container) return null;

    // 解析 sequence 区域为结构化数组 [{type:'blank'|'fixed', value:'41'|'42'|...|'A'|'B'|...}]
    const seqNodes = doc.querySelectorAll('[data-section="sequence"] .seq-box');
    const sequenceItems = [...seqNodes].map(n => ({
      type: n.classList.contains('seq-fixed') ? 'fixed' : 'blank',
      value: n.classList.contains('seq-fixed') ? (n.dataset.fixed || n.textContent.trim()) : n.textContent.trim(),
    }));

    return {
      type: container.dataset.type || '',
      variant: container.dataset.variant || 'default',
      year: container.dataset.year || year,
      directions: doc.querySelector('[data-section="directions"]')?.innerHTML || '',
      sequence: doc.querySelector('[data-section="sequence"]')?.innerHTML || '',
      sequenceItems, // 结构化 sequence [{type, value}]
      paragraphs: doc.querySelectorAll('[data-section="paragraphs"] .paragraph'),
      headings: doc.querySelectorAll('[data-section="headings"] .option-item'),
      article: doc.querySelector('[data-section="article"]')?.innerHTML || '',
      comments: doc.querySelectorAll('[data-section="comments"] .comment-block'),
      options: doc.querySelectorAll('[data-section="options"] .option-item'),
    };
  } catch {
    return null;
  }
}

// 渲染新题型HTML（基于独立HTML文件的结构化数据）
async function renderNewtypeHtml(year, pbox, qbox) {
  // 先清空
  pbox.innerHTML = '';
  qbox.innerHTML = '';

  const data = await parseNewtypeHtml(year);
  if (!data) {
    // HTML文件不存在，回退到旧逻辑
    const s = paper.sections?.[activeSection];
    if (s) renderNewtypeQuestions(s, qbox);
    return;
  }

  const { type, variant, directions, sequenceItems, paragraphs, headings, article, comments, options } = data;
  const yearAnswers = answersJson[year]?.Section_II_Reading_Comprehension?.Part_B || {};

  // Tag行
  const tagHtml = `
    <div class="flex gap-2 mb-3">
      <span class="px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300">${type}</span>
      ${variant !== 'default' ? '<span class="px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300">匹配变体</span>' : ''}
    </div>`;

  //  Directions
  const directionsHtml = `<div class="directions selectable text-sm text-slate-500 italic border-b border-slate-200 dark:border-slate-700 pb-3 mb-4">${directions}</div>`;

  // ========== 渲染中间区域（pbox）==========

  // 答案切换按钮HTML（默认隐藏答案）
  const toggleBtnHtml = `
    <div class="answer-toggle-bar mb-3">
      <button id="toggle-newtype-answer" class="text-xs btn btn-ghost px-2 py-1 border border-slate-300 dark:border-slate-600 rounded">👁 显示答案</button>
    </div>`;

  if (type === '排序题') {
    // --- 排序题 ---
    // 用 sequenceItems 渲染顶部排列顺序图（从HTML解析出的结构化数据）
    const seqDiagram = '<div class="sequence flex flex-wrap gap-1 items-center mb-4">' +
      sequenceItems.map((item, idx) => {
        if (item.type === 'fixed') {
          return `<span class="inline-flex items-center justify-center min-w-[42px] h-10 px-2 bg-slate-100 dark:bg-slate-700 border-2 border-slate-400 rounded text-sm font-bold">${item.value}</span>`;
        } else {
          return `<span class="inline-flex items-center justify-center min-w-[42px] h-10 px-2 border-2 border-dashed border-slate-400 rounded text-sm font-bold text-slate-500">${item.value}</span>`;
        }
      }).join('<span class="seq-arrow text-slate-400 mx-1">→</span>') +
      '</div>';
    pbox.innerHTML = tagHtml + directionsHtml + seqDiagram +
      `<div class="paragraphs-area">${[...paragraphs].map(p => {
        const label = p.dataset.label;
        const fixed = p.dataset.fixed === 'true';
        // 替换原标签为 (A) 格式
        const labelHtml = `<div class="paragraph-label font-bold text-blue-600 dark:text-blue-400 mb-1">(${label})</div>`;
        const content = p.innerHTML;
        return `<div class="paragraph selectable mb-3 p-3 border border-slate-200 dark:border-slate-700 rounded-lg ${fixed ? 'border-l-4 border-slate-400 bg-slate-50 dark:bg-slate-800/50' : ''}" data-label="${label}" data-fixed="${fixed}">${labelHtml}${content}</div>`;
      }).join('')}</div>`;

    // --- 右侧：排序提示卡 ---
    // 根据 sequenceItems 交替显示 41→B→42→C→43→H→44→A→45 格式
    let seqHtml = toggleBtnHtml;
    seqHtml += '<div class="sequence-hint p-3 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 answers-container">';
    seqHtml += '<div class="text-xs text-slate-500 mb-2 font-medium">排列顺序</div>';
    seqHtml += '<div class="flex flex-wrap gap-1 items-center">';
    sequenceItems.forEach((item, idx) => {
      if (item.type === 'blank') {
        seqHtml += `<span class="inline-flex items-center justify-center min-w-[36px] h-8 px-2 border-2 border-dashed border-slate-400 rounded text-sm font-bold text-slate-600 dark:text-slate-300">${item.value}</span>`;
      } else {
        seqHtml += `<span class="inline-flex items-center justify-center min-w-[36px] h-8 px-2 bg-white dark:bg-slate-700 border-2 border-solid border-slate-400 rounded text-sm font-bold text-slate-600 dark:text-slate-300">${item.value}</span>`;
      }
      if (idx < sequenceItems.length - 1) seqHtml += `<span class="seq-arrow text-slate-400 mx-0.5">→</span>`;
    });
    seqHtml += '</div>';
    // 答案序列（默认隐藏）
    if (Object.keys(yearAnswers).length) {
      seqHtml += '<div class="mt-3 pt-3 border-t border-slate-200 dark:border-slate-600 answer-reveal hidden">';
      seqHtml += '<div class="text-xs text-slate-500 mb-2">正确答案</div>';
      seqHtml += '<div class="flex flex-wrap gap-1 items-center">';
      // 按 sequenceItems 顺序，把答案填入对应位置
      const answerItems = sequenceItems.map(item => {
        if (item.type === 'fixed') return null; // 固定位置不显示答案
        const ans = yearAnswers[item.value]; // item.value 是题号如 '41'
        return ans || null;
      }).filter(Boolean);
      answerItems.forEach((ans, idx) => {
        seqHtml += `<span class="inline-flex items-center justify-center min-w-[36px] h-8 px-2 bg-green-100 dark:bg-green-900 border-2 border-solid border-green-400 dark:border-green-600 rounded text-sm font-bold text-green-700 dark:text-green-300">${ans}</span>`;
        if (idx < answerItems.length - 1) seqHtml += `<span class="seq-arrow text-slate-400 mx-0.5">→</span>`;
      });
      seqHtml += '</div></div>';
    }
    seqHtml += '</div>';
    qbox.innerHTML = seqHtml;

    // 绑定排序题答案切换
    qbox.querySelector('#toggle-newtype-answer')?.addEventListener('click', function () {
      const hidden = this.dataset.showing !== 'true';
      this.dataset.showing = hidden ? 'true' : 'false';
      this.textContent = hidden ? '🙈 隐藏答案' : '👁 显示答案';
      qbox.querySelectorAll('.answer-reveal').forEach(el => el.classList.toggle('hidden', !hidden));
    });

  } else if (type === '小标题题') {
    // --- 小标题题 ---
    pbox.innerHTML = tagHtml + directionsHtml +
      `<div class="article-area prose-passage">${article}</div>`;
    // 渲染7个小标题选项（卡片无高亮，答案统一在折叠区域显示）
    qbox.innerHTML = toggleBtnHtml + [...headings].map(h => {
      const opt = h.dataset.option;
      return `<div class="newtype-option-card selectable bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm mb-3" data-option="${opt}">
        <div class="flex items-start gap-2">
          <span class="font-bold text-blue-600 dark:text-blue-400 text-lg shrink-0">${opt}</span>
          <p class="text-sm flex-1 whitespace-pre-wrap">${h.textContent.trim()}</p>
        </div>
      </div>`;
    }).join('');

    // 折叠答案区域（按次序显示答案如 GBEFA）
    if (Object.keys(yearAnswers).length) {
      const answerLetters = Object.entries(yearAnswers)
        .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
        .map(([, v]) => v)
        .join('');
      qbox.insertAdjacentHTML('beforeend', `
        <div class="answer-text-area mt-4 p-3 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
          <div class="text-xs text-slate-500 mb-1">答案</div>
          <div class="text-base font-bold tracking-wider text-blue-600 dark:text-blue-400">${answerLetters}</div>
        </div>`);
    }

    // 绑定小标题题答案折叠切换
    qbox.querySelector('#toggle-newtype-answer')?.addEventListener('click', function () {
      const hidden = this.dataset.showing !== 'true';
      this.dataset.showing = hidden ? 'true' : 'false';
      this.textContent = hidden ? '🙈 隐藏答案' : '👁 显示答案';
      qbox.querySelector('.answer-text-area')?.classList.toggle('hidden', !hidden);
    });

  } else if (type === '七选五') {
    if (variant === 'matching') {
      // --- 七选五·匹配变体 ---
      pbox.innerHTML = tagHtml + directionsHtml +
        `<div class="comments-area">${[...comments].map(c => {
          const num = c.dataset.blank;
          return `<div class="comment-block selectable mb-4 p-3 border border-slate-200 dark:border-slate-700 rounded-lg" data-blank="${num}">
            <div class="comment-name text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">${c.querySelector('.comment-name')?.innerHTML || ''}</div>
            <div class="comment-content text-sm text-slate-600 dark:text-slate-400">${c.querySelector('.comment-content')?.innerHTML || ''}</div>
          </div>`;
        }).join('')}</div>`;
      // 右侧7选项（卡片无高亮，答案统一在折叠区域显示）
      qbox.innerHTML = toggleBtnHtml + [...options].map(o => {
        const opt = o.dataset.option;
        return `<div class="newtype-option-card selectable bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm mb-3" data-option="${opt}">
          <div class="flex items-start gap-2">
            <span class="font-bold text-blue-600 dark:text-blue-400 text-lg shrink-0">${opt}</span>
            <p class="text-sm flex-1 whitespace-pre-wrap">${o.textContent.trim().replace(/^[A-Z]\.\s*/, '')}</p>
          </div>
        </div>`;
      }).join('');

      // 折叠答案区域（按次序显示答案如 GBEFA）
      if (Object.keys(yearAnswers).length) {
        const answerLetters = Object.entries(yearAnswers)
          .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
          .map(([, v]) => v)
          .join('');
        qbox.insertAdjacentHTML('beforeend', `
          <div class="answer-text-area mt-4 p-3 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
            <div class="text-xs text-slate-500 mb-1">答案</div>
            <div class="text-base font-bold tracking-wider text-blue-600 dark:text-blue-400">${answerLetters}</div>
          </div>`);
      }

      qbox.querySelector('#toggle-newtype-answer')?.addEventListener('click', function () {
        const hidden = this.dataset.showing !== 'true';
        this.dataset.showing = hidden ? 'true' : 'false';
        this.textContent = hidden ? '🙈 隐藏答案' : '👁 显示答案';
        qbox.querySelector('.answer-text-area')?.classList.toggle('hidden', !hidden);
      });
    } else {
      // --- 七选五·经典 ---
      const articleWithBlanks = article.replace(
        /<span class="blank-line"[^>]*>(\d+)<\/span>/g,
        (_, num) => `<span class="blank-line text-slate-400 border-2 border-dashed border-slate-400 rounded px-3 py-1 text-sm font-bold">[${num}]</span>`
      );
      pbox.innerHTML = tagHtml + directionsHtml +
        `<div class="article-area prose-passage selectable">${articleWithBlanks}</div>`;
      // 右侧7选项（卡片无高亮，答案统一在折叠区域显示）
      qbox.innerHTML = toggleBtnHtml + [...options].map(o => {
        const opt = o.dataset.option;
        return `<div class="newtype-option-card selectable bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm mb-3" data-option="${opt}">
          <div class="flex items-start gap-2">
            <span class="font-bold text-blue-600 dark:text-blue-400 text-lg shrink-0">${opt}</span>
            <p class="text-sm flex-1 whitespace-pre-wrap">${o.textContent.trim().replace(/^[A-Z]\.\s*/, '')}</p>
          </div>
        </div>`;
      }).join('');

      // 折叠答案区域（按次序显示答案如 GBEFA）
      if (Object.keys(yearAnswers).length) {
        const answerLetters = Object.entries(yearAnswers)
          .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
          .map(([, v]) => v)
          .join('');
        qbox.insertAdjacentHTML('beforeend', `
          <div class="answer-text-area mt-4 p-3 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
            <div class="text-xs text-slate-500 mb-1">答案</div>
            <div class="text-base font-bold tracking-wider text-blue-600 dark:text-blue-400">${answerLetters}</div>
          </div>`);
      }

      qbox.querySelector('#toggle-newtype-answer')?.addEventListener('click', function () {
        const hidden = this.dataset.showing !== 'true';
        this.dataset.showing = hidden ? 'true' : 'false';
        this.textContent = hidden ? '🙈 隐藏答案' : '👁 显示答案';
        qbox.querySelector('.answer-text-area')?.classList.toggle('hidden', !hidden);
      });
    }
  }

  // 绑定划词功能（确保所有selectable元素可唤醒气泡）
  if (!selectionBound) bindSelection();
  else {
    // 重新扫描新加入的selectable元素
    document.querySelectorAll('.selectable:not([data-selection-bound])').forEach(el => {
      el.dataset.selectionBound = 'true';
    });
  }
}

// 渲染答案切换按钮和新题型答案容器
function renderAnswerToggle() {
  const s = paper.sections?.[activeSection];
  if (!s) return;

  // 收集当前section的答案
  const qs = s.kind === 'reading' && s.subtexts
    ? s.subtexts.flatMap(st => st.questions || [])
    : (s.questions || []);
  const answers = qs.filter(q => q.answer).map((q, idx) => ({
    num: q.num || idx + 1,
    answer: q.answer
  }));

  let html = '';

  if (s.kind === 'newtype') {
    // 新题型：根据类型显示不同容器
    const isOrdering = answers.length > 0 && String(answers[0].answer).length > 1;

    if (isOrdering) {
      // 段落排序题：答案容器默认隐藏
      html = `
        <div class="newtype-answer-panel mb-3">
          <button class="toggle-newtype-answer text-xs btn btn-ghost px-2 py-1">显示排序答案 ▼</button>
          <div class="newtype-answer-content hidden mt-2 p-3 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
            ${answers.map(a => `<div class="text-sm mb-1">${a.num}题答案：${escapeHtml(a.answer)}</div>`).join('')}
          </div>
        </div>`;
    } else {
      // 七选五：答案容器，点击切换显示
      html = `
        <div class="newtype-answer-panel mb-3">
          <button class="toggle-newtype-answer text-xs btn btn-ghost px-2 py-1">显示七选五答案 ▼</button>
          <div class="newtype-answer-content hidden mt-2 p-3 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
            <div class="flex gap-2 flex-wrap">
              ${answers.map(a => `<span class="px-2 py-1 bg-slate-100 dark:bg-slate-700 rounded text-sm">${a.num}. ${escapeHtml(a.answer)}</span>`).join('')}
            </div>
          </div>
        </div>`;
    }
  } else if (s.kind === 'cloze' || s.kind === 'reading') {
    // 完型/阅读：答案容器（可折叠），分组显示，与选项高亮独立
    // 收集所有答案字符串
    let allAnswers = [];
    let label = '';
    if (s.kind === 'cloze') {
      allAnswers = (s.questions || []).map(q => q.answer || '');
      label = '完形填空';
    } else if (s.kind === 'reading' && s.subtexts?.length) {
      // 阅读按 Text 分组，每个 Text 独立一行
      allAnswers = s.subtexts.map((st, si) => {
        const nums = (st.questions || []).map(q => q.answer || '');
        return { label: st.title || `Text ${si + 1}`, answers: nums };
      });
    }

    const renderGroups = (answers) => {
      // 把答案每5个分组
      const groups = [];
      for (let i = 0; i < answers.length; i += 5) {
        groups.push(answers.slice(i, i + 5).join(''));
      }
      return groups.map((g, gi) =>
        `<span class="answer-group-chip">${g}</span>`
      ).join(' ');
    };

    let answerListHtml = '';
    if (s.kind === 'cloze' && allAnswers.length) {
      answerListHtml = `<div class="answer-list-chips flex gap-2 flex-wrap mt-2">${renderGroups(allAnswers)}</div>`;
    } else if (s.kind === 'reading' && Array.isArray(allAnswers)) {
      answerListHtml = allAnswers.map(item =>
        `<div class="mb-2">
          <div class="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">${item.label}</div>
          <div class="answer-list-chips flex gap-2 flex-wrap">${renderGroups(item.answers)}</div>
        </div>`
      ).join('');
    }

    html = `
      <div class="answer-list-container mb-3" style="position:sticky;top:0;z-index:10;background:var(--bg-color);padding:6px 0;">
        <button id="toggle-cloze-reading-answer" class="text-xs btn btn-ghost px-2 py-1 border border-slate-300 dark:border-slate-600 rounded">👁 显示答案</button>
        <div class="answer-list-content hidden mt-2 p-3 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
          ${answerListHtml}
        </div>
      </div>`;
  }

  // 插入到questions-box最上方
  const qbox = document.getElementById('questions-box');
  if (qbox) {
    // 移除已有的答案面板
    const existingPanel = qbox.querySelector('.newtype-answer-panel, .answer-toggle-bar, .answer-list-container');
    if (existingPanel) existingPanel.remove();
    qbox.insertAdjacentHTML('afterbegin', html);
  }

  // 绑定切换按钮事件
  if (s.kind === 'newtype') {
    const toggleBtn = qbox?.querySelector('.toggle-newtype-answer');
    toggleBtn?.addEventListener('click', () => {
      const content = qbox.querySelector('.newtype-answer-content');
      if (content) {
        content.classList.toggle('hidden');
        toggleBtn.textContent = content.classList.contains('hidden') ? '显示排序答案 ▼' : '隐藏排序答案 ▶';
      }
    });
  } else if (s.kind === 'cloze' || s.kind === 'reading') {
    // 完型/阅读答案容器折叠 + 选项高亮切换
    const toggleBtn = qbox?.querySelector('#toggle-cloze-reading-answer');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        window._paperShowAnswer = !window._paperShowAnswer;
        // 直接操作 DOM：切换容器显隐 + 更新按钮文字，不走 renderSection 避免重置 DOM
        const answerListContent = qbox?.querySelector('.answer-list-content');
        if (answerListContent) answerListContent.classList.toggle('hidden');
        toggleBtn.textContent = window._paperShowAnswer ? '🙈 隐藏答案' : '👁 显示答案';
        // 仅更新选项卡片的绿色高亮样式（不加回 qbox.innerHTML）
        document.querySelectorAll('.question-card').forEach(card => {
          const answerSpan = card.querySelector('.answer-letter');
          if (!answerSpan) return;
          const correct = answerSpan.dataset.answer || '';
          card.querySelectorAll('.option-item').forEach(opt => {
            opt.classList.toggle('bg-green-100', window._paperShowAnswer && opt.dataset.letter === correct);
            opt.classList.toggle('dark:bg-green-900/40', window._paperShowAnswer && opt.dataset.letter === correct);
            opt.classList.toggle('text-green-800', window._paperShowAnswer && opt.dataset.letter === correct);
            opt.classList.toggle('dark:text-green-200', window._paperShowAnswer && opt.dataset.letter === correct);
            opt.classList.toggle('font-medium', window._paperShowAnswer && opt.dataset.letter === correct);
          });
        });
      });
    }
  }
}

function bindLLM() {
  document.getElementById('analyze-passage').addEventListener('click', analyzePassage);
  document.getElementById('clear-llm-history')?.addEventListener('click', async () => {
    if (!confirm('确定清空所有 AI 解析历史？')) return;
    await api.del('/api/llm/history');
    llmHistory = [];
    currentHistoryIndex = -1;
    updateHistoryUI();
    document.getElementById('llm-output').innerHTML = '<div class="text-slate-400 text-xs">历史已清空</div>';
  });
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
  const r = await api.post('/api/llm/analyze-sentence', {
    paperId: paper?.id,
    sectionIndex: activeSection,
    subtextIndex: activeSubtext,
    sentence: text,
    passage: currentPassage()
  });
  setOutput(r.result || r.error || '无结果', false, r.title);
}

// 划词翻译（词典/翻译句子/长难句解析）
function bindSelection() {
  if (selectionBound) return;
  selectionBound = true;
  const popup = document.getElementById('selection-popup');
  let currentSelection = '';
  // 追踪本次 mouseup 是不是真的"新选中了文本"
  // mousedown 在外部 -> mouseup 时有选区 -> 才视为选词，菜单弹出；否则隐藏
  let mousedownInsidePopup = false;
  let mousedownInsideSelectable = false;

  document.addEventListener('mousedown', e => {
    mousedownInsidePopup = popup.contains(e.target);
    const passageBox = document.getElementById('passage-box');
    const questionsBox = document.getElementById('questions-box');
    mousedownInsideSelectable = (passageBox && passageBox.contains(e.target)) ||
                                (questionsBox && questionsBox.contains(e.target));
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

    // 必须从原文区或题目区开始选（支持所有题型）
    const passageBox = document.getElementById('passage-box');
    const questionsBox = document.getElementById('questions-box');
    const isInPassage = passageBox && (passageBox.contains(sel.anchorNode) || passageBox.contains(sel.focusNode));
    const isInQuestions = questionsBox && (questionsBox.contains(sel.anchorNode) || questionsBox.contains(sel.focusNode));

    if (!isInPassage && !isInQuestions) {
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

    // 每次新选词时，重置"生词本"按钮的初始状态（避免上次操作残留的 disabled）
    const wbBtn = document.getElementById('popup-wordbook');
    wbBtn.textContent = '+生词本';
    wbBtn.disabled = false;
    wbBtn.dataset.added = '0';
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
    // 防止重复点击
    if (btn.dataset.busy === '1') return;
    btn.dataset.busy = '1';

    const resetButtonLater = (text, ms = 1500) => {
      setTimeout(() => {
        // 仅当本次选词未被替换时才更新（避免与新选词重置逻辑冲突）
        if (btn.dataset.added !== '1') {
          btn.textContent = text;
        }
        btn.disabled = false;
        btn.dataset.busy = '0';
      }, ms);
    };

    // 检测是否为词组
    const isPhrase = /\s/.test(currentSelection.trim());
    if (isPhrase) {
      if (!confirm(`检测到您选中的是词组 "${currentSelection.slice(0, 40)}${currentSelection.length > 40 ? '...' : ''}"，是否将其加入生词本？`)) {
        btn.dataset.busy = '0';
        return;
      }
    }

    // 预检查是否已存在（当天）
    try {
      const checkRes = await api.get('/api/wordbook/check?word=' + encodeURIComponent(currentSelection));
      if (checkRes.exists) {
        btn.textContent = '已在生词本';
        btn.dataset.added = '1';  // 标记本次已加入
        // 1.5 秒后恢复到当前选词对应的状态（新选词时会由 mouseup 重置）
        resetButtonLater('已在生词本', 1500);
        return;
      }
    } catch (e) {
      // 预检查失败，继续尝试添加
      console.warn('Wordbook check failed:', e);
    }

    try {
      // 先查询词典获取释义
      const r = await api.get('/api/dict/lookup?word=' + encodeURIComponent(currentSelection));
      const result = await api.post('/api/wordbook', {
        word: currentSelection,
        translation: (r.translations || []).map(t => t.target).join('；'),
        pos: (r.translations[0] || {}).pos,
        context: currentSelection
      });
      if (result.duplicated) {
        btn.textContent = '已存在';
        btn.dataset.added = '1';
        resetButtonLater('已存在', 1500);
      } else {
        btn.textContent = '已加入 ✓';
        btn.dataset.added = '1';
        // 成功后不自动重置，按钮保持"已加入"直到下次选词
        btn.disabled = false;
        btn.dataset.busy = '0';
      }
    } catch (e) {
      btn.textContent = '加入失败';
      resetButtonLater('+生词本', 2000);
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
    // 恢复上次选择的引擎
    const lastEngine = loadLastEngine();
    if (lastEngine) sel.value = lastEngine;
    // 监听选择变化并保存
    sel.addEventListener('change', () => saveLastEngine(sel.value));
  } catch {
    // 引擎列表加载失败不影响主功能
  }
}

// ── 翻译题结构化解析渲染 ───────────────────────────────────────────────────────
async function renderTranslationAnswers(year, qbox) {
  const data = await api.get(`/api/translation-answers/${year}`).catch(() => null);
  if (!data?.questions?.length) {
    // 无答案数据时，回退到原有渲染方式
    const s = paper.sections?.[activeSection];
    const qs = s?.questions || [];
    qbox.innerHTML = qs.length ? qs.map((q, qi) => renderQuestionCard(q, qi, 'translation')).join('') : '';
    return;
  }

  let html = '';
  const sectionQuestions = paper.sections?.[activeSection]?.questions || [];
  data.questions.forEach((q, i) => {
    const originalQ = sectionQuestions.find(sq => sq.num === q.num) || {};
    html += renderTranslationCard(q, i, originalQ.stem || '');
  });
  qbox.innerHTML = html;

  // 手风琴交互：点击题号行展开/收起
  qbox.querySelectorAll('.trans-card-header').forEach(header => {
    header.addEventListener('click', () => {
      const card = header.closest('.trans-answer-card');
      const isOpen = card.classList.contains('trans-card-open');
      // 收起所有
      qbox.querySelectorAll('.trans-answer-card').forEach(c => c.classList.remove('trans-card-open'));
      // 若之前未展开，则展开当前再滚动
      if (!isOpen) {
        card.classList.add('trans-card-open');
        smoothScrollTo(card);
      }
    });
  });

  // 双击卡片任意位置：收起
  qbox.querySelectorAll('.trans-answer-card').forEach(card => {
    card.addEventListener('dblclick', () => {
      card.classList.remove('trans-card-open');
    });
  });

  // AI 解析按钮
  qbox.querySelectorAll('.trans-ai-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      analyzeQuestion(Number(btn.dataset.qi));
    });
  });
}

function renderTranslationCard(q, qi, stem) {
  const sa = q.structureAnalysis || {};
  const ts = q.translationStrategy || {};
  const kv = q.keyVocabulary || [];
  const kg = q.keyGrammar || [];
  const techniques = ts.techniques || [];
  const pitfalls = ts.pitfalls || [];
  const subordinateClauses = sa.subordinateClauses || [];
  const modifiers = sa.modifiers || [];

  return `
<div class="trans-answer-card" data-num="${q.num}">
  <div class="trans-card-header">
    <div class="trans-card-title-group">
      <span class="trans-card-num">第${q.num}题</span>
      <span class="trans-card-stem">${escapeHtml(stem)}</span>
    </div>
    <span class="trans-card-toggle">▶</span>
  </div>
  <div class="trans-card-body">
    ${sectionHtml('标准译文', escapeHtml(q.translation))}
    ${sectionHtml('句子结构剖析', `
      <div class="trans-struct-item"><span class="trans-label">基本句型：</span>${escapeHtml(sa.sentencePattern || '—')}</div>
      <div class="trans-struct-item"><span class="trans-label">主句骨干：</span>${escapeHtml(sa.mainClause || '—')}</div>
      ${subordinateClauses.length ? `<div class="trans-struct-item"><span class="trans-label">从句列表：</span>${subordinateClauses.map(sc =>
        `<span class="trans-clause-tag">${escapeHtml(sc.type)}</span>${escapeHtml(sc.content)}（${escapeHtml(sc.function)}）`
      ).join('；')}</div>` : ''}
      ${modifiers.length ? `<div class="trans-struct-item"><span class="trans-label">修饰成分：</span>${modifiers.map(m => escapeHtml(m)).join('；')}</div>` : ''}
    `)}
    ${sectionHtml('核心词汇', kv.map(w =>
      `<div class="trans-vocab-item">
        <span class="trans-word">${escapeHtml(w.word)}</span>
        <span class="trans-phonetic">${escapeHtml(w.phonetic || '')}</span>
        <span class="trans-meaning">${escapeHtml(w.meaning || '')}</span>
        <div class="trans-usage">${escapeHtml(w.usage || '')}</div>
      </div>`
    ).join(''))}
    ${sectionHtml('重点语法', kg.map(g =>
      `<div class="trans-grammar-item">
        <div class="trans-gram-point">${escapeHtml(g.point || '')}</div>
        <div class="trans-gram-explain">${escapeHtml(g.explanation || '')}</div>
        <div class="trans-gram-in">${escapeHtml(g.inSentence || '')}</div>
      </div>`
    ).join(''))}
    ${sectionHtml('翻译策略', `
      <div class="trans-strat-item"><span class="trans-label">断句切分：</span>${escapeHtml(ts.segmentation || '—')}</div>
      <div class="trans-strat-item"><span class="trans-label">句式重组：</span>${escapeHtml(ts.restructuring || '—')}</div>
      ${techniques.length ? `<div class="trans-strat-item"><span class="trans-label">翻译技巧：</span>${techniques.map(t =>
        `<span class="trans-tech-tag">${escapeHtml(t.name)}</span>${escapeHtml(t.application)}`
      ).join('；')}</div>` : ''}
      ${pitfalls.length ? `<div class="trans-strat-item"><span class="trans-label">常见陷阱：</span>${pitfalls.map(p => escapeHtml(p)).join('；')}</div>` : ''}
    `)}
    <div class="trans-ai-row">
      <button class="trans-ai-btn btn btn-ghost text-xs" data-qi="${qi}">🤖 AI 解析此题</button>
    </div>
  </div>
</div>`;
}

function sectionHtml(title, content) {
  if (!content || !content.trim()) return '';
  return `<div class="trans-section">
    <div class="trans-section-title">${title}</div>
    <div class="trans-section-content">${content}</div>
  </div>`;
}

// 慢速丝滑滚动到目标元素（800ms），仅滚动右侧卡片容器
function smoothScrollTo(el) {
  if (!el) return;
  const container = document.querySelector('.questions-column');
  if (!container) return;
  const containerTop = container.getBoundingClientRect().top;
  const elTop = el.getBoundingClientRect().top;
  const targetScrollTop = container.scrollTop + (elTop - containerTop);
  const startScrollTop = container.scrollTop;
  const diff = targetScrollTop - startScrollTop;
  const duration = 800;
  const startTime = performance.now();
  function step(now) {
    const elapsed = now - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const eased = progress < 0.5 ? 4 * progress * progress * progress : 1 - Math.pow(-2 * progress + 2, 3) / 2;
    container.scrollTo({ top: startScrollTop + diff * eased });
    if (progress < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

init();
