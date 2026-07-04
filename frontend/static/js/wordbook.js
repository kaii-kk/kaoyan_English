let allWords = [];

async function init() {
  const data = await api.get('/api/wordbook');
  allWords = data.words || [];
  const dates = [...new Set(allWords.map((w) => w.date))].sort().reverse();
  const sel = document.getElementById('date-select');
  sel.innerHTML = dates.length
    ? dates.map((d) => `<option value="${d}">${d} (${allWords.filter((w) => w.date === d).length})</option>`).join('')
    : '<option value="">暂无生词</option>';
  sel.addEventListener('change', render);
  document.getElementById('export-day').addEventListener('click', () => exportTxt(sel.value));
  document.getElementById('export-all').addEventListener('click', () => exportTxt('all'));
  initEditModal();
  render();
}

function render() {
  const date = document.getElementById('date-select').value;
  const root = document.getElementById('words');
  const list = date ? allWords.filter((w) => w.date === date) : allWords;
  if (!list.length) {
    root.innerHTML = '<div class="text-slate-400 text-sm">暂无生词。在真题阅读页划词后点击「+生词本」即可加入。</div>';
    return;
  }
  root.innerHTML = list
    .map(
      (w) => `
    <div class="bg-white dark:bg-slate-800 rounded-lg p-3 shadow-sm flex items-start justify-between gap-3">
      <div>
        <div class="font-bold">${escapeHtml(w.word)} <span class="text-xs text-slate-400 font-normal">${escapeHtml(w.pos || '')}</span></div>
        <div class="text-sm text-slate-600 dark:text-slate-300">${escapeHtml(w.translation || '—')}</div>
        ${w.context ? `<div class="text-xs text-slate-400 mt-1 italic">"${escapeHtml(w.context.slice(0, 80))}"</div>` : ''}
        <div class="text-xs text-slate-400 mt-1">${w.date}</div>
      </div>
      <div class="flex gap-2">
        <button data-id="${w.createdAt}" class="edit-word btn btn-ghost text-xs">编辑</button>
        <button data-id="${w.createdAt}" class="del-word btn btn-ghost text-xs">删除</button>
      </div>
    </div>`
    )
    .join('');
  root.querySelectorAll('.del-word').forEach((b) => {
    b.addEventListener('click', async () => {
      await api.del('/api/wordbook/' + b.dataset.id);
      allWords = allWords.filter((w) => String(w.createdAt) !== b.dataset.id);
      render();
    });
  });
  root.querySelectorAll('.edit-word').forEach((b) => {
    b.addEventListener('click', () => openEditModal(b.dataset.id));
  });
}

function exportTxt(date) {
  location.href = '/api/wordbook/export?date=' + encodeURIComponent(date);
}

// 编辑弹窗逻辑
let editingId = null;

function initEditModal() {
  const modal = document.getElementById('edit-modal');
  const wordInput = document.getElementById('edit-word');
  const posInput = document.getElementById('edit-pos');
  const transInput = document.getElementById('edit-translation');
  const saveBtn = document.getElementById('edit-save');
  const cancelBtn = document.getElementById('edit-cancel');

  cancelBtn.addEventListener('click', () => closeEditModal());
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeEditModal();
  });

  saveBtn.addEventListener('click', async () => {
    if (!editingId) return;
    const word = wordInput.value.trim();
    const translation = transInput.value.trim();
    const pos = posInput.value.trim();
    if (!word) return;
    try {
      await api.put('/api/wordbook/' + editingId, { word, translation, pos });
      const idx = allWords.findIndex(w => String(w.createdAt) === editingId);
      if (idx >= 0) {
        allWords[idx].word = word;
        allWords[idx].translation = translation;
        allWords[idx].pos = pos;
      }
      closeEditModal();
      render();
    } catch (e) {
      alert('保存失败：' + e.message);
    }
  });
}

function openEditModal(id) {
  editingId = id;
  const w = allWords.find(w => String(w.createdAt) === id);
  if (!w) return;
  document.getElementById('edit-word').value = w.word || '';
  document.getElementById('edit-pos').value = w.pos || '';
  document.getElementById('edit-translation').value = w.translation || '';
  document.getElementById('edit-modal').classList.remove('hidden');
  document.getElementById('edit-word').focus();
}

function closeEditModal() {
  editingId = null;
  document.getElementById('edit-modal').classList.add('hidden');
}

init();
