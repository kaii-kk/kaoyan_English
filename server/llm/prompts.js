// 默认 LLM 提示词模板（命名函数形式，方便单独复用 / 文档化 / 单测）

// 统一收尾：禁止使用 Markdown 语法，避免前端纯文本展示出现裸符号
const NO_MARKDOWN_TAIL = `
（请直接输出纯文本内容，不要使用 Markdown 语法如 **加粗**、# 标题、- 列表、代码块、链接等；
用阿拉伯数字编号（如 1. 2.）和换行来组织段落结构。）`;

function analyzeQuestion(ctx) {
  return `你是一名考研英语辅导老师。请分析下面这道阅读题。
【年份/科目】${ctx.paperTitle || ''}
【原文片段】
${ctx.passage || '(未提供原文，请基于题干分析)'}

【题干】${ctx.stem}
【选项】
${(ctx.options || []).map((o, i) => `${'ABCD'[i]}. ${o}`).join('\n')}
【正确答案】${ctx.answer || '(未知)'}

请输出：
1. 题型判断（主旨/细节/推断/词义/态度等）
2. 正确项依据（定位原文，说明为何对）
3. 干扰项分析（逐项说明错在哪）
4. 解题思路与陷阱提示
用中文，条理清晰，控制在 300 字内。${NO_MARKDOWN_TAIL}`;
}

function analyzePassage(ctx) {
  return `你是一名考研英语辅导老师。请分析下面这篇阅读理解原文。
【年份/科目】${ctx.paperTitle || ''}
【原文】
${ctx.passage}

请输出：
1. 文章主旨（一句话）
2. 段落结构梳理
3. 核心词汇与短语（含中文释义，5-8 个）
4. 长难句提示（指出最值得拆解的 1-2 句）
用中文，条理清晰。${NO_MARKDOWN_TAIL}`;
}

function analyzeSentence(ctx) {
  return `你是一名考研英语语法老师。请拆解下面这个长难句。
【句子】${ctx.sentence}
${ctx.passage ? `【上下文】${ctx.passage}` : ''}

请输出：
1. 参考译文
2. 句子主干（主谓宾/主系表）
3. 从句与修饰成分逐层拆解
4. 关键语法点
5. 难词释义（如有）
用中文，结构化呈现。${NO_MARKDOWN_TAIL}`;
}

export const PROMPTS = { analyzeQuestion, analyzePassage, analyzeSentence };

// 每个提示词可用的占位符说明（暴露给前端配置页）
export const PROMPT_PLACEHOLDERS = {
  analyzeQuestion: [
    { name: 'paperTitle', desc: '试卷年份/科目标题' },
    { name: 'passage',    desc: '原文片段（可能为空）' },
    { name: 'stem',       desc: '题干' },
    { name: 'options',    desc: '选项数组（自动以 A./B./C./D. 前缀拼接）' },
    { name: 'answer',     desc: '正确答案（ABCD）' },
  ],
  analyzePassage: [
    { name: 'paperTitle', desc: '试卷年份/科目标题' },
    { name: 'passage',    desc: '原文完整文本' },
  ],
  analyzeSentence: [
    { name: 'sentence', desc: '选中的长难句' },
    { name: 'passage',  desc: '上下文（可能为空）' },
  ],
};

// 替换 ${name} 或 ${ctx.name}，未提供则填空串
function renderTemplate(tpl, ctx) {
  const flat = ctx || {};
  return String(tpl).replace(/\$\{([^}]+)\}/g, (_, expr) => {
    const path = expr.trim().split('.');
    let v = flat;
    for (const k of path) v = v?.[k];
    if (v === undefined || v === null) return '';
    return Array.isArray(v) ? v.join('\n') : String(v);
  });
}

// 运行时构建提示词：优先使用 overrides（用户自定义），否则使用默认模板
export function buildPrompt(name, ctx, overrides = {}) {
  const fn = PROMPTS[name];
  if (typeof fn !== 'function') throw new Error(`unknown prompt: ${name}`);
  const override = overrides?.[name];
  if (override && String(override).trim()) return renderTemplate(override, ctx);
  return fn(ctx || {});
}

// 渲染默认模板字符串（供前端配置页展示用）
export function getDefaultPromptText(name, sample = {}) {
  const fn = PROMPTS[name];
  return fn ? fn(sample) : '';
}