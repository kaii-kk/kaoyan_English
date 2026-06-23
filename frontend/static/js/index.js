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
  // 真卷在前（按年份倒序、卷种字典序），示例卷统一排到末尾
  list = [...list].sort((a, b) => {
    const sa = a.isSample ? 1 : 0;
    const sb = b.isSample ? 1 : 0;
    if (sa !== sb) return sa - sb;
    return b.year - a.year || a.examType.localeCompare(b.examType);
  });
  if (!list.length) {
    root.innerHTML = '<div class="col-span-full text-slate-400 text-sm">暂无数据。请先运行 scraper/scrape.py 生成 data/papers.json。</div>';
    return;
  }
  // 示例卡视觉降级：虚线左边框、透明度、悬停不放大
  const sampleCls = 'block rounded-xl bg-white dark:bg-slate-800 border-l-4 border-dashed border-slate-300 dark:border-slate-600 shadow-sm transition p-4 opacity-70 hover:opacity-100 hover:bg-slate-50 dark:hover:bg-slate-800/70';
  root.innerHTML = list
    .map(
      (p) => {
        const isSample = p.isSample;
        const typeBorder = isSample ? '' : (TYPE_COLOR[p.examType] || '');
        const cardCls = isSample
          ? sampleCls
          : `block rounded-xl bg-white dark:bg-slate-800 border-l-4 ${typeBorder} shadow-sm hover:shadow-md transition p-4`;
        const badge = isSample
          ? '<span class="ml-1 inline-block px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 align-middle">示例</span>'
          : '';
        const sectionLabel = isSample
          ? `${p.sectionCount} 个分区 · 示例`
          : `${p.sectionCount} 个分区`;
        return `
    <a href="/paper.html?id=${encodeURIComponent(p.id)}" data-sample="${isSample ? '1' : '0'}"
       class="${cardCls}">
      <div class="flex items-center justify-between">
        <div class="text-xl font-bold">${p.year}</div>${badge}
      </div>
      <div class="text-xs text-slate-500 mt-1">${TYPE_LABEL[p.examType] || p.examType}</div>
      <div class="text-xs text-slate-400 mt-1">${sectionLabel}</div>
    </a>`;
      }
    )
    .join('');
}

init();
