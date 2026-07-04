const api = {
  get: (u) => fetch(u).then((r) => r.json()),
  post: (u, body) =>
    fetch(u, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => r.json()),
  put: (u, body) =>
    fetch(u, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => r.json()),
  del: (u, body) =>
    fetch(u, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    }).then((r) => r.json()),
};

function qs(name) {
  return new URLSearchParams(location.search).get(name);
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 主题切换
function initTheme() {
  const btn = document.getElementById('theme-toggle');
  if (btn) {
    btn.addEventListener('click', () => {
      document.documentElement.classList.toggle('dark');
      localStorage.setItem('theme', document.documentElement.classList.contains('dark') ? 'dark' : 'light');
    });
  }
}

document.addEventListener('DOMContentLoaded', initTheme);

// ── LLM 输出渲染（HTML 直出 + Markdown 兜底） ───────────────────────────────

// 兜底：手写 Markdown 渲染（仅当 LLM 输出 Markdown 时使用）
function renderMarkdown(text) {
  if (!text) return '';
  let html = escapeHtml(text);

  // 代码块 ```...``` —— 用占位符保护，避免内部被进一步处理
  const codeBlocks = [];
  html = html.replace(/```([\s\S]*?)```/g, (_, code) => {
    codeBlocks.push(code);
    return `__CB_${codeBlocks.length - 1}__`;
  });

  // 表格 | col1 | col2 | \n | --- | --- | \n | ... |
  const tables = [];
  html = html.replace(/((?:\|[^\n]+\|[ \t]*\n)+)\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|[ \t]*\n((?:\|[^\n]+\|[ \t]*\n?)+)/g, (_, headerBlock, bodyBlock) => {
    const headerLine = headerBlock.trim().split('\n')[0];
    const headerCells = headerLine.split('|').map(s => s.trim()).filter(Boolean);
    if (!headerCells.length) return _;
    const bodyLines = bodyBlock.trim().split('\n').filter(Boolean);
    const bodyRows = bodyLines.map(line =>
      line.split('|').map(s => s.trim()).filter(Boolean)
    ).filter(r => r.length);

    const tableHtml = '<table class="llm-table"><thead><tr>' +
      headerCells.map(h => '<th>' + h + '</th>').join('') +
      '</tr></thead><tbody>' +
      bodyRows.map(r => '<tr>' + r.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('') +
      '</tbody></table>';
    tables.push(tableHtml);
    return `__TABLE_${tables.length - 1}__\n`;
  });

  // 块级引用 > xxx
  html = html.replace(/^&gt;\s?(.+)$/gm, '<blockquote class="llm-quote">$1</blockquote>');

  // 水平线 ---
  html = html.replace(/^---+$/gm, '<hr class="llm-hr">');

  // 标题 # ## ###
  html = html.replace(/^###\s+(.+)$/gm, '<h3 class="llm-h3">$1</h3>');
  html = html.replace(/^##\s+(.+)$/gm, '<h2 class="llm-h2">$1</h2>');
  html = html.replace(/^#\s+(.+)$/gm, '<h1 class="llm-h1">$1</h1>');

  // 中文标签【xxx】
  html = html.replace(/(【[^】]+】)/g, '<span class="llm-tag">$1</span>');

  // 编号项 1. xxx / 2、xxx / （3）xxx / (4) xxx
  html = html.replace(/^(\s*)([1-9][0-9]*[\.、]|[(（][1-9][0-9]*[)）])\s*/gm,
    '$1<span class="llm-num">$2</span> ');

  // 无序列表 - xxx / * xxx
  html = html.replace(/^[-*]\s+(.+)$/gm, '<li class="llm-li">$1</li>');

  // 关键字（保持与之前一致）
  html = html.replace(/(参考答案|句子主干|从句与修饰|关键语法点|难词释义|解题思路|干扰项分析|题型判断|文章主旨|段落结构|核心词汇|长难句提示|正确项依据|高分常用句式|高级词汇与短语|写作思路梳理|亮点词汇|亮点句式|总体评价|文章结构分析|全文中文翻译|题目类型判断|写作框架|高分句式|推荐词汇与短语|常见偏题点|审题要点|论证技巧|可借鉴之处|改进建议|仿写要点)/g,
    '<span class="llm-kw">$1</span>');

  // 链接 [text](url)
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g,
    '<a class="llm-link" href="$2" target="_blank" rel="noopener">$1</a>');

  // 粗体 **text**
  html = html.replace(/\*\*([^*\n]+)\*\*/g, '<span class="llm-em">$1</span>');

  // 斜体 *text*
  html = html.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<em class="llm-italic">$2</em>');

  // 行内代码 `code`
  html = html.replace(/`([^`\n]+)`/g, '<code class="llm-code-inline">$1</code>');

  // 还原代码块
  html = html.replace(/__CB_(\d+)__/g, (_, i) =>
    `<pre class="llm-code-block">${codeBlocks[Number(i)]}</pre>`);

  // 还原表格
  html = html.replace(/__TABLE_(\d+)__/g, (_, i) => tables[Number(i)] || '');

  return html;
}

// 主入口：智能路由（HTML 直出 + Markdown 兜底）
function renderLLM(text) {
  if (!text) return '';
  const stripped = String(text).trim();

  // 检测是否含 HTML 标签
  const hasHTML = /<\s*(p|h[1-6]|ul|ol|li|strong|em|code|pre|blockquote|table|thead|tbody|tr|th|td|br|div)\b/i.test(stripped);

  if (hasHTML && typeof DOMPurify !== 'undefined') {
    // 走 HTML 净化路径
    return DOMPurify.sanitize(stripped, {
      ALLOWED_TAGS: [
        'p', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i',
        'ul', 'ol', 'li', 'blockquote', 'pre', 'code',
        'table', 'thead', 'tbody', 'tr', 'th', 'td', 'br', 'div', 'span'
      ],
      ALLOWED_ATTR: ['class', 'href', 'target', 'rel'],
      FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input'],
      FORBID_ATTR: ['onerror', 'onclick', 'onload', 'onmouseover', 'onfocus', 'onblur', 'style', 'src']
    });
  }

  // 兜底：手写 Markdown 渲染
  return renderMarkdown(stripped);
}
