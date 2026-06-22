function todayStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function init() {
  const input = document.getElementById('date-input');
  input.value = todayStr();
  input.addEventListener('change', load);
  document.getElementById('save-note').addEventListener('click', saveNote);
  load();
}

async function load() {
  const date = document.getElementById('date-input').value;
  const data = await api.get('/api/study-log?date=' + date);
  const logs = data.logs || [];
  const totalSec = logs.reduce((a, l) => a + (l.durationSec || 0), 0);
  const totalWords = logs.reduce((a, l) => a + (l.wordsAdded || 0), 0);
  const papers = logs.filter((l) => l.paperId).length;

  document.getElementById('summary').innerHTML = `
    <div class="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm text-center">
      <div class="text-2xl font-bold">${papers}</div><div class="text-xs text-slate-500">练习试卷</div>
    </div>
    <div class="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm text-center">
      <div class="text-2xl font-bold">${Math.round(totalSec / 60)}</div><div class="text-xs text-slate-500">学习(分钟)</div>
    </div>
    <div class="bg-white dark:bg-slate-800 rounded-xl p-4 shadow-sm text-center">
      <div class="text-2xl font-bold">${totalWords}</div><div class="text-xs text-slate-500">新增生词</div>
    </div>`;

  const noteLog = logs.find((l) => !l.paperId);
  document.getElementById('note').value = noteLog?.notes || '';

  const records = logs.filter((l) => l.paperId);
  document.getElementById('records').innerHTML = records.length
    ? records.map((l) => `<div class="bg-white dark:bg-slate-800 rounded-lg p-3 flex justify-between"><span>📄 ${escapeHtml(l.paperId)}</span><span class="text-slate-400">${Math.round((l.durationSec || 0) / 60)} 分钟 · ${l.wordsAdded || 0} 词</span></div>`).join('')
    : '<div class="text-slate-400">今日暂无练习记录。打开一套真题即可自动记录。</div>';
}

async function saveNote() {
  const date = document.getElementById('date-input').value;
  const notes = document.getElementById('note').value;
  await api.post('/api/study-log/note', { date, notes });
  const btn = document.getElementById('save-note');
  btn.textContent = '已保存 ✓';
  setTimeout(() => (btn.textContent = '保存笔记'), 1500);
}

init();
