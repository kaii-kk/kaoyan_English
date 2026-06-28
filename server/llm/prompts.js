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

function decomposeEssay(ctx) {
  return `你是一名考研英语作文辅导老师。请分析下面这道作文题。
【题目】${ctx.topic}

请输出：
1. 题目类型与主题判断（图表/书信/议论文等）
2. 写作思路梳理（开头怎么写、中间段观点、结尾如何收束）
3. 高分常用句式（3-5个，带中文说明）
4. 高级词汇与短语推荐（5-8个，带中文释义）
用中文，条理清晰。${NO_MARKDOWN_TAIL}`;
}

function generateEssay(ctx) {
  return `你是一名考研英语作文辅导老师。请根据以下题目生成一篇完整的考研英语范文。
【题目】${ctx.topic}
${ctx.requirements ? `【写作要求】${ctx.requirements}` : ''}

要求：
1. 字数约 160-200 词（英语一），结构完整
2. 包含开头、中间段落、结尾
3. 使用至少 3 个高级句式
4. 使用至少 5 个高级词汇或短语
请直接输出范文正文，不要解释。${NO_MARKDOWN_TAIL}`;
}

function analyzeEssay(ctx) {
  return `你是一个英语老师。用户会上传考研英语的范文，请你完成以下任务：
【范文】
${ctx.essay}

请输出：
1. 全文中文翻译（通顺流畅，符合考研标准）
2. 文章结构分析（开头方式、段落安排、结尾方式）
3. 亮点词汇与短语（5-8个，说明为何好）
4. 亮点句式（2-3个，分析其语法结构与表达效果）
5. 总体评价（优点、可以改进的地方）
用中文，结构化呈现。${NO_MARKDOWN_TAIL}`;
}

function extractTopicFromImage() {
  return `请识别图片中的考研英语作文题目，输出：
1. 识别出的题目原文（英文或中文）
2. 题目类型判断（图表/书信/议论文等）
3. 写作思路梳理（开头、中间段、结尾的建议）
4. 高分常用句式（3-5个，带中文说明）
5. 高级词汇与短语推荐（5-8个，带中文释义）
用中文，条理清晰。${NO_MARKDOWN_TAIL}`;
}

function extractEssayFromImage() {
  return `请识别图片中的考研英语范文，输出：
1. 识别出的范文原文
2. 全文中文翻译
3. 文章结构分析（开头方式、段落安排、结尾方式）
4. 亮点词汇与短语（5-8个，说明为何好）
5. 亮点句式（2-3个，分析其语法结构与表达效果）
6. 总体评价（优点、可以改进的地方）
用中文，结构化呈现。${NO_MARKDOWN_TAIL}`;
}

// ── 作文辅助专用提示词（结构化输出） ──────────────────────────────────────

function essayAnalyze(ctx) {
  const hasImage = ctx.hasImage;
  const hasText = ctx.hasText;
  const userText = ctx.userText || '';

  let inputSection = '';
  if (hasImage) {
    inputSection += '【输入方式】图片识别\n请先将图片中的原始内容完整输出（保持原始排版，不使用 Markdown 格式），然后进行分析。\n';
  }
  if (hasText) {
    inputSection += `【用户输入】\n${userText}\n`;
  }

  return `角色：考研英语命题分析专家
任务：分析考研英语作文题目${hasImage ? '（图片输入，需先 OCR 输出原文）' : ''}

${inputSection}
请严格按照以下结构输出，每个模块用"【模块名】"作为标题：

【原始内容】${hasImage ? '\n（若为图片输入，完整输出图片中的文字内容，保持原始排版）' : '\n（根据用户输入整理出的题目原文）'}

【题目类型】
- 大类：图表题 / 书信题 / 议论文 / 其他
- 具体形式：柱状图/饼图/折线图/书信/通知/议论文等
- 适用考试：英语一 / 英语二

【审题要点】
1. 核心话题：（一句话概括题目讨论的核心话题）
2. 关键信息：（列出题目中的关键数据或要点，逐条列出）
3. 写作要求：（字数/格式/特殊要求）

【写作框架】
- 第一段（引言段）：（具体建议：如何引入话题、如何描述图表/引出论点）
- 第二段（主体段）：（具体建议：分几个层次展开、每层写什么）
- 第三段（结论段）：（具体建议：如何总结、提出建议或展望）

【高分句式】（给出 3-5 个可直接套用的句式，标注适用位置）
1. [开头段] ...
2. [主体段] ...
3. [结论段] ...

【推荐词汇与短语】（给出 5-8 个高分词汇/短语，附中文释义和使用语境）
1. ...
2. ...

【常见偏题点】（列出 2-3 个审题容易犯的错误，帮助避坑）
1. ...
2. ...

请用中文输出，条理清晰，结构完整。不要使用 Markdown 语法（如 **加粗**、# 标题、- 列表）；用阿拉伯数字编号和【】标签来组织内容。`;
}

function essayModelEssay(ctx) {
  const hasImage = ctx.hasImage;
  const hasText = ctx.hasText;
  const userText = ctx.userText || '';

  let inputSection = '';
  if (hasImage) {
    inputSection += '【输入方式】图片识别\n请先将图片中的原始内容完整输出（保持原始排版，不使用 Markdown 格式），然后进行分析。\n';
  }
  if (hasText) {
    inputSection += `【用户输入】\n${userText}\n`;
  }

  return `角色：考研英语范文鉴赏专家
任务：深度解析考研英语范文${hasImage ? '（图片输入，需先 OCR 输出原文）' : ''}

${inputSection}
请严格按照以下结构输出，每个模块用"【模块名】"作为标题：

【原始内容】${hasImage ? '\n（若为图片输入，完整输出图片中的文字内容，保持原始排版）' : '\n（根据用户输入整理出的范文原文）'}

【全文翻译】
（将范文逐段翻译为通顺的中文，保持段落结构）

【文章结构分析】
- 开头方式：（引用数据/提出观点/引出话题等，具体说明该范文怎么写的）
- 段落安排：（共几段，每段的核心论点是什么）
- 结尾方式：（总结/呼吁/展望等，具体说明该范文怎么写的）
- 衔接手段：（使用了哪些过渡词/句，如何实现段落间的逻辑衔接）

【语言亮点】
- 高级词汇（5-8个）：逐个列出，说明词义、词性、为何用得好、可替换的普通词是什么
- 精彩短语（3-5个）：逐个列出，说明搭配和使用语境
- 亮点句式（2-3个）：完整抄录原句，分析其语法结构（从句类型/特殊语法），说明表达效果

【论证技巧】
- 论点展开方式：（举例/对比/因果/让步等，具体指出哪些段落用了什么手法）
- 说服力分析：（该范文哪些地方让论证更有说服力）

【可借鉴之处】（列出 3-5 个可以直接学习并运用到自己作文中的具体技巧）
1. ...
2. ...

【改进建议】（指出 1-2 个可以写得更好的地方，并给出修改示例）
1. ...

【仿写要点】（如果要仿写这篇范文的风格，需要抓住哪几个核心特征）
1. ...

请用中文输出，条理清晰，分析深入。不要使用 Markdown 语法（如 **加粗**、# 标题、- 列表）；用阿拉伯数字编号和【】标签来组织内容。`;
}

function essayPolish(ctx) {
  const hasImage = ctx.hasImage;
  const hasText = ctx.hasText;
  const userText = ctx.userText || '';

  let inputSection = '';
  if (hasImage) {
    inputSection += '【输入方式】图片识别\n请先将图片中的原始内容完整输出（保持原始排版，不使用 Markdown 格式），然后进行润色。\n';
  }
  if (hasText) {
    inputSection += `【用户输入】\n${userText}\n`;
  }

  return `角色：考研英语写作润色专家
任务：润色修改考研英语作文${hasImage ? '（图片输入，需先 OCR 输出原文）' : ''}

${inputSection}
请严格按照以下结构输出，每个模块用"【模块名】"作为标题：

【原始内容】${hasImage ? '\n（若为图片输入，完整输出图片中的文字内容，保持原始排版）' : '\n（根据用户输入整理出的作文原文）'}

【评分与诊断】
- 预估分数档：（优秀/良好/及格/不及格，给出判断依据）
- 主要问题：（逐条列出，按严重程度排序）
  1. [严重] ...
  2. [中等] ...
  3. [轻微] ...

【逐段修改】
（对每个段落分别给出：原文问题 → 修改后版本 → 修改理由）

第一段：
- 原文问题：...
- 修改后：...
- 修改理由：...

第二段：
- 原文问题：...
- 修改后：...
- 修改理由：...

（以此类推）

【全文润色版】
（输出完整的润色后作文，可直接使用）

【逐句对照】（选取 5-8 个最值得改进的句子，给出原文 → 修改版 → 修改说明）
1. 原文：...
   修改：...
   说明：...
2. ...

【词汇升级】（列出 5-8 个可替换的普通词 → 高级词，附中文释义和使用语境）
1. 普通: ... → 高级: ...（释义：...，语境：...）
2. ...

【句式优化】（给出 2-3 个可以替换为更高级表达的句式，附改写示例）
1. 原句：...
   优化：...
   效果：...

【核心改进清单】（给出 3-5 条最重要的修改建议，帮助快速抓住提升重点）
1. ...
2. ...

请用中文输出，修改建议要具体可操作。不要使用 Markdown 语法（如 **加粗**、# 标题、- 列表）；用阿拉伯数字编号和【】标签来组织内容。`;
}

export const PROMPTS = { analyzeQuestion, analyzePassage, analyzeSentence, decomposeEssay, generateEssay, analyzeEssay, extractTopicFromImage, extractEssayFromImage, essayAnalyze, essayModelEssay, essayPolish };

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
  decomposeEssay: [
    { name: 'topic', desc: '作文题目' },
  ],
  generateEssay: [
    { name: 'topic',       desc: '作文题目' },
    { name: 'requirements', desc: '写作要求（可选）' },
  ],
  analyzeEssay: [
    { name: 'essay', desc: '范文全文' },
  ],
  extractTopicFromImage: [],
  extractEssayFromImage: [],
  essayAnalyze: [
    { name: 'hasImage', desc: '是否包含图片输入（true/false）' },
    { name: 'hasText', desc: '是否包含文字输入（true/false）' },
    { name: 'userText', desc: '用户输入的文字内容' },
  ],
  essayModelEssay: [
    { name: 'hasImage', desc: '是否包含图片输入（true/false）' },
    { name: 'hasText', desc: '是否包含文字输入（true/false）' },
    { name: 'userText', desc: '用户输入的文字内容' },
  ],
  essayPolish: [
    { name: 'hasImage', desc: '是否包含图片输入（true/false）' },
    { name: 'hasText', desc: '是否包含文字输入（true/false）' },
    { name: 'userText', desc: '用户输入的文字内容' },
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