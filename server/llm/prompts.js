// 默认 LLM 提示词模板（命名函数形式，方便单独复用 / 文档化 / 单测）

// 统一收尾：直接输出结构化 HTML 片段以便前端正确渲染
const NO_MARKDOWN_TAIL = `
（请直接输出结构化 HTML 片段以便前端正确渲染：
  - 段落用 <p>...</p> 包裹（也可直接换行）
  - 标题/模块名用 <h3>...</h3>（也可继续用【xxx】）
  - 列表用 <ul><li>...</li></ul> 或 <ol><li>...</li></ol>
  - 加粗用 <strong>...</strong>，斜体用 <em>...</em>
  - 行内代码用 <code>...</code>，代码块用 <pre><code>...</code></pre>
  - 引用用 <blockquote>...</blockquote>
  - 严禁输出 <script>、<style>、<iframe> 等危险标签
  - 严禁输出 <a href="javascript:..."> 等危险链接
  - 严禁使用 Markdown 语法（如 **加粗**、# 标题、- 列表、代码块），统一用 HTML 标签
示例：
<h3>【参考答案】</h3>
<p>1. 题型判断：这是一道细节题。</p>
<ul>
  <li>定位原文：第2段第3句。</li>
  <li>关键信息：<strong>artificial intelligence</strong>。</li>
</ul>
）`;

// 作文辅助专用：HTML 输出指令（轻量版——作文输出以【】标签结构为主，HTML 增强可读性）
const HTML_OUTPUT_TAIL = `
（输出格式要求：
  - 每个模块标题用 <h3>【模块名】</h3> 包裹
  - 段落正文用 <p>...</p> 包裹
  - 编号列表用 <ol><li>...</li></ol>
  - 无序要点用 <ul><li>...</li></ul>
  - 强调用 <strong>...</strong>
  - 表格用 <table><thead><tr><th>列1</th><th>列2</th></tr></thead><tbody>...</tbody></table>
  - 英文单词/短语可加 <code>...</code>
  - 严禁输出 Markdown 语法（**加粗**、# 标题、- 列表、代码块等）
  - 严禁输出 <script>、<style>、<iframe> 等危险标签
）`;

function analyzeQuestion(ctx) {
  const allQuestions = ctx.allQuestions || [];
  const currentIndex = ctx.questionIndex ?? 0;

  // 把正确答案字母对应的真实单词一并注入（避免 LLM 把字母当单词）
  let answerWithWord = ctx.answer || '(未知)';
  if (ctx.answer && ctx.options) {
    const letter = String(ctx.answer).trim().toUpperCase();
    const idx = 'ABCD'.indexOf(letter);
    const word = idx >= 0 ? ctx.options[idx] : '';
    if (word) answerWithWord = `${letter}（即 "${word}"）`;
  }

  let questionsContext = '';
  if (allQuestions.length > 0) {
    questionsContext = `\n【所有题目】（当前第 ${currentIndex + 1} 题）\n` +
      allQuestions.map((q, i) => {
        const marker = i === currentIndex ? '▶ ' : '  ';
        const opts = (q.options || []).map((o, oi) => `${'ABCD'[oi]}. ${o}`).join('\n');
        // 题目的答案也补充真实单词（仅完型需要）
        let answerLine = '';
        if (q.answer) {
          const l = String(q.answer).trim().toUpperCase();
          const oi = 'ABCD'.indexOf(l);
          const w = oi >= 0 ? (q.options || [])[oi] : '';
          answerLine = w ? `\n答案：${l}（即 "${w}"）` : `\n答案：${l}`;
        }
        return `${marker}题${q.num || (i + 1)}：${q.stem}${opts ? '\n' + opts : ''}${answerLine}`;
      }).join('\n');
  }

  return `你是一名考研英语辅导老师。请分析下面这道${ctx.sectionKind === 'cloze' ? '完形填空' : '阅读'}题。
【年份/科目】${ctx.paperTitle || ''}
【原文片段】
${ctx.passage || '(未提供原文，请基于题干分析)'}
${questionsContext}
【当前题干】${ctx.stem}
【选项】
${(ctx.options || []).map((o, i) => `${'ABCD'[i]}. ${o}`).join('\n')}
【正确答案】${answerWithWord}

注意：${ctx.sectionKind === 'cloze' ? '完型填空中正确答案已明确给出字母 + 对应真实单词，禁止猜测或编造其他答案。' : ''}

请输出：
1. 题型判断（主旨/细节/推断/词义/态度等）
2. 正确项依据（定位原文，说明为何对）
3. 干扰项分析（逐项说明错在哪）
4. 解题思路与陷阱提示
用中文，条理清晰，控制在 300 字内。${NO_MARKDOWN_TAIL}`;
}

function analyzePassage(ctx) {
  const allQuestions = ctx.allQuestions || [];

  let questionsContext = '';
  if (allQuestions.length > 0) {
    questionsContext = '\n【本篇题目汇总】\n' +
      allQuestions.map((q, i) => {
        const opts = (q.options || []).map((o, oi) => `${'ABCD'[oi]}. ${o}`).join('\n');
        // 完型题额外给出"答案字母 → 真实单词"映射，避免 LLM 猜错
        let answerLine = '';
        if (q.answer) {
          const letter = String(q.answer).trim().toUpperCase();
          const idx = 'ABCD'.indexOf(letter);
          const word = idx >= 0 ? (q.options || [])[idx] : '';
          answerLine = word ? `\n答案：${letter}（即 "${word}"）` : `\n答案：${letter}`;
        }
        return `题${q.num || (i + 1)}：${q.stem}${opts ? '\n' + opts : ''}${answerLine}`;
      }).join('\n\n');
  }

  return `你是一名考研英语辅导老师。请分析下面这篇${ctx.sectionKind === 'cloze' ? '完形填空' : '阅读理解'}原文。
【年份/科目】${ctx.paperTitle || ''}
【原文】
${ctx.passage}
${questionsContext}

注意：${ctx.sectionKind === 'cloze' ? '完型填空中已为每题提供"答案字母 + 对应真实单词"，请直接使用该单词，禁止猜测或编造其他答案。' : ''}

请输出：
1. 文章主旨（一句话）
2. 段落结构梳理
3. 核心词汇与短语（含中文释义，5-8 个）
4. 长难句提示（指出最值得拆解的 1-2 句）
5. 题目解题提示${allQuestions.length > 0 ? `（本篇共 ${allQuestions.length} 题，注意题干关键词与原文的对应关系）` : ''}
用中文，条理清晰。${NO_MARKDOWN_TAIL}`;
}

function analyzeSentence(ctx) {
  let clozeContext = '';
  if (ctx.clozeAnswers) {
    // clozeAnswers 可能是 { "1": {letter: "B", word: "prone"} } 或旧格式 { "1": "B" }
    const entries = Object.entries(ctx.clozeAnswers).map(([num, ans]) => {
      if (typeof ans === 'string') return `第 ${num} 空 → ${ans}`;
      if (ans && ans.word) return `第 ${num} 空 → "${ans.word}"（答案 ${ans.letter}）`;
      return `第 ${num} 空 → ${JSON.stringify(ans)}`;
    }).join('，');
    clozeContext = `\n【完型填空答案（已从题目选项映射获得，禁止凭猜测）】${entries}`;
  }

  return `你是一名考研英语语法老师。请拆解下面这个长难句。
【句子】${ctx.sentence}${clozeContext}
${ctx.passage ? `【上下文】${ctx.passage}` : ''}

注意：句中形如 "__N__(单词)" 或 "[N=单词(字母)]" 的占位符表示完型填空第 N 空的真实答案（已经从题目选项中映射），请直接使用该单词/短语，禁止猜测或编造其他答案。

请输出结构化 HTML：
1. <h3>【参考译文】</h3> + <p>译文</p>
2. <h3>【句子主干】</h3> + <p>主谓宾/主系表</p>
3. <h3>【从句与修饰】</h3> + <ul><li>逐层拆解</li></ul>
4. <h3>【关键语法点】</h3> + <ul><li>...</li></ul>
5. <h3>【难词释义】</h3> + <table>（列：英文 / 中文释义 / 词性 / 例句，至少3-5行）

用中文，结构化呈现。${NO_MARKDOWN_TAIL}`;
}

function translateText(ctx) {
  return `你是一名考研英语翻译专家。请将下面的英文内容翻译成通顺自然的中文。

【英文内容】
${ctx.text}
${ctx.context ? `\n【上下文】\n${ctx.context}` : ''}

请输出结构化 HTML：
1. <h3>【完整译文】</h3> + <p>通顺自然的中文译文</p>
2. <h3>【关键短语与术语】</h3> + <ul><li>短语 / 中文释义</li></ul>（5-8 个）
3. <h3>【翻译要点】</h3> + <ul><li>词性转换 / 语序调整 / 增译 / 省译等技巧说明</li></ul>

用中文，结构化呈现。${NO_MARKDOWN_TAIL}`;
}

function analyzeTranslation(ctx) {
  return `你是一名考研英语翻译专家。请分析下面这道翻译题。

【年份/科目】${ctx.paperTitle || ''}
${ctx.passage ? `【上下文段落】\n${ctx.passage}\n` : ''}

【待翻译句子 ${ctx.num ? `（第 ${ctx.num} 题）` : ''}】
${ctx.sentence}

请输出结构化 HTML：
1. <h3>【参考译文】</h3> + <p>通顺自然的中文译文，符合考研标准</p>
2. <h3>【关键术语表】</h3> + <table>（列：英文 / 中文释义 / 词性，至少 3-5 行）
3. <h3>【翻译技巧】</h3> + <ul><li>说明采用了哪些翻译技巧：词性转换 / 语序调整 / 增译 / 省译 / 拆分 / 倒译 等</li></ul>
4. <h3>【易错点】</h3> + <ul><li>...</li></ul>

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

请用中文输出，条理清晰，结构完整。${HTML_OUTPUT_TAIL}`;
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

请用中文输出，条理清晰，分析深入。${HTML_OUTPUT_TAIL}`;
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

请用中文输出，修改建议要具体可操作。${HTML_OUTPUT_TAIL}`;
}

// LLM 翻译默认提示词（要求 JSON 结构化输出）
function llmTranslate(ctx) {
  const from = ctx.langFrom || 'en';
  const to = ctx.langTo || 'zh';
  const text = ctx.text || '';
  const context = ctx.context ? `\n\nContext (for reference only, do not translate):\n${ctx.context}` : '';
  return `You are a professional translator. Translate the following text from ${from} to ${to}.

Strict output requirements:
- Reply with a JSON object ONLY, no other text before or after
- The JSON must have a "translation" field with the translated text
- No explanations, no reasoning, no notes, no markdown fences
- Just the raw JSON like: {"translation": "your translation here"}

Text to translate:
${text}${context}`;
}

export const PROMPTS = { analyzeQuestion, analyzePassage, analyzeSentence, translateText, analyzeTranslation, decomposeEssay, generateEssay, analyzeEssay, extractTopicFromImage, extractEssayFromImage, essayAnalyze, essayModelEssay, essayPolish, llmTranslate };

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
  translateText: [
    { name: 'text',    desc: '需要翻译的英文内容' },
    { name: 'context', desc: '上下文（可能为空）' },
  ],
  analyzeTranslation: [
    { name: 'paperTitle', desc: '试卷年份/科目标题' },
    { name: 'passage',    desc: '上下文段落（可能为空）' },
    { name: 'sentence',   desc: '待翻译的英文句子' },
    { name: 'num',        desc: '题号（可选）' },
  ],
  llmTranslate: [
    { name: 'langFrom', desc: '源语言代码（如 en）' },
    { name: 'langTo',   desc: '目标语言代码（如 zh）' },
    { name: 'text',     desc: '需要翻译的英文内容' },
    { name: 'context',  desc: '上下文（可选）' },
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