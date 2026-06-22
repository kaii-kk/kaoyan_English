# 考研英语真题 JSON Schema 规范

## 文件位置
- 原始 OCR JSON：`json/layout*.json`（miningU 输出）
- 规范化 papers：`data/papers/{id}.json`（每个年份一个文件）
- 汇总索引：`data/papers.json`（由所有 papers/*.json 合并）

## Paper Schema

```ts
type Paper = {
  id: string;              // 如 "2017-1" / "1998"（2010 前为 unified）
  year: number;             // 1998..今年
  examType: 'unified' | 'english1' | 'english2';
  title: string;            // "2017年考研英语一"
  sourceUrl: string;
  pdfUrl: string | null;
  sections: Section[];
};

type Section = ClozeSection | ReadingSection | NewtypeSection | TranslationSection | WritingSection;

type ClozeSection = {
  kind: 'cloze';
  title: '完形填空';
  passage: string;          // 含 20 个空号 (如 "__1__" 占位)
  questions: ChoiceQuestion[];  // 20 道
};

type ReadingSection = {
  kind: 'reading';
  title: '阅读理解';
  subtexts: ReadingSubtext[];  // 4 个 Text
};

type ReadingSubtext = {
  title: 'Text 1' | 'Text 2' | 'Text 3' | 'Text 4';
  passage: string;
  questions: ChoiceQuestion[];  // 每篇 5 道 (21-25, 26-30, ...)
};

type NewtypeSection = {
  kind: 'newtype';
  title: '新题型';
  passage?: string;          // 段落匹配题的选项段落 (A-G)
  questions: NewtypeQuestion[];  // 5 道 (41-45)
};

type TranslationSection = {
  kind: 'translation';
  title: '翻译';
  passage: string;          // 一段英文原文
  questions?: { num: number; stem: string }[];  // 5 句翻译题 (46-50)
};

type WritingSection = {
  kind: 'writing_a' | 'writing_b';
  title: '写作 A' | '写作 B';
  prompt: string;            // 题目要求（应用文/图表作文/话题作文）
  questions?: never[];       // 写作无客观题
};

type ChoiceQuestion = {
  num: number;              // 1-45 (全局编号)
  stem: string;
  options: [string, string, string, string];  // 4 选 1
  answer?: string;          // A | B | C | D | A-F (新题型多选项)
};

type NewtypeQuestion = {
  num: number;
  stem: string;              // 段落匹配题通常只有 Directions
  options?: string[];        // A-G 段落
  answer?: string;          // 答案字母
};
```

## 字段约束

| 板块 | 题目数量 | 题号范围 |
|------|---------|---------|
| 完形填空 | 20 | 1-20 |
| 阅读 Text 1 | 5 | 21-25 |
| 阅读 Text 2 | 5 | 26-30 |
| 阅读 Text 3 | 5 | 31-35 |
| 阅读 Text 4 | 5 | 36-40 |
| 新题型 | 5 | 41-45 |
| 翻译 | 5 (句子) | 46-50 |
| 写作 A | 0 | - |
| 写作 B | 0 | - |

## 答案来源

客观题答案存于 `data/answers.json`，由 `apply-answers.mjs` 应用到对应 `questions[].answer`。