const TYPE_LABEL = { unified: '统考', english1: '英语一', english2: '英语二' };
const TYPE_COLOR = {
  unified: 'border-slate-300 dark:border-slate-600',
  english1: 'border-blue-400',
  english2: 'border-emerald-400',
};
let allPapers = [];

async function init() {
  const status = await api.get('/api/status');
  const s = document.getElementById('status');
  const bits = [];
  bits.push(status.llm ? '✅ 大模型已配置' : '⚠️ 大模型未配置(走 Mock)');
  bits.push(status.dict ? '✅ 微软词典已配置' : '⚠️ 微软词典未配置(走兜底)');
  bits.push(status.papersLoaded ? '✅ 真题已加载' : '⚠️ 未找到真题数据，请先运行爬虫');
  s.innerHTML = bits.map((b) => `<span class="mr-3">${b}</span>`).join('');

  const data = await api.get('/api/papers');
  allPapers = data.papers || [];
  render('all');

  document.querySelectorAll('.filter-btn').forEach((b) => {
    b.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach((x) => {
        x.classList.remove('bg-blue-600', 'text-white');
        x.classList.add('bg-white', 'dark:bg-slate-800', 'border', 'border-slate-300', 'dark:border-slate-600');
      });
      b.classList.add('bg-blue-600', 'text-white');
      b.classList.remove('bg-white', 'dark:bg-slate-800', 'border', 'border-slate-300', 'dark:border-slate-600');
      render(b.dataset.filter);
    });
  });
}

function render(filter) {
  const root = document.getElementById('catalog');
  let list = allPapers;
  if (filter !== 'all') list = list.filter((p) => p.examType === filter);
  list = [...list].sort((a, b) => b.year - a.year || a.examType.localeCompare(b.examType));
  if (!list.length) {
    root.innerHTML = '<div class="col-span-full text-slate-400 text-sm">暂无数据。请先运行 scraper/scrape.py 生成 data/papers.json。</div>';
    return;
  }
  root.innerHTML = list
    .map(
      (p) => `
    <a href="/paper.html?id=${encodeURIComponent(p.id)}"
       class="block rounded-xl bg-white dark:bg-slate-800 border-l-4 ${TYPE_COLOR[p.examType] || ''} shadow-sm hover:shadow-md transition p-4">
      <div class="text-xl font-bold">${p.year}</div>
      <div class="text-xs text-slate-500 mt-1">${TYPE_LABEL[p.examType] || p.examType}</div>
      <div class="text-xs text-slate-400 mt-1">${p.sectionCount} 个分区</div>
    </a>`
    )
    .join('');
}

init();
