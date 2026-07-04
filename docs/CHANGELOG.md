# 更新日志

本项目的版本变更与功能更新记录。

## 格式说明

- 遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 规范
- 版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)：主版本.次版本.修订号
- `Added` 新增 / `Changed` 变更 / `Fixed` 修复 / `Removed` 移除

---

## [2.0.1] - 2026-07-05

### Fixed
- **完型/阅读答案容器与高亮联动**：修复 toggle 点击后答案容器失踪、选项绿色高亮失效的问题；改为直接操作 DOM 显隐，避免 `renderSection` 重置 DOM 树

---

## [2.0.0] - 2026-07-05

### Added
- **完型/阅读答案高亮开关**：题目列顶部新增 sticky 切换按钮，点击显示/隐藏正确答案绿色高亮
- **AI辅助面板导航栏按钮**：导航栏新增"AI辅助面板 ▼"按钮，与作文辅助等链接同级；点击呼起面板到初始位置
- **AI面板双击切换**：双击面板标题"AI辅助面板"字样可展开/折叠
- **选项标签去重**：统一处理 "A. A) ..." 格式数据，避免重复选项标号

### Changed
- **AI面板默认位置**：由右下角改为左下角 (`left: 1.5rem; bottom: 1.5rem`)
- **AI面板折叠状态**：固定高度42px，仅显示标题栏和展开箭头，隐藏所有操作按钮
- **AI面板层级**：z-index 提升至 50，确保始终在最前方
- **拖动防误触**：拖动超过2px才触发，避免单击时误移动面板
- **选项渲染正则**：由 `/^[A-G]\.\s*/i` 升级为 `/^[A-G][\.\)]\s*/i`，兼容 "A) " 格式

### Fixed
- 修复AI面板拖动后点击（不移动）导致位置异常的bug
- 修复选项 "A. A) Some" 显示为 "A. A. A) Some" 的重复标签问题

---

## [1.1.1] - 2026-06-29

### Added
- **翻译引擎配置重构**：统一 `translateApis` 配置结构，支持按 provider 指定 API Key / Endpoint / 模型参数
- **Ollama 支持**：新增 Ollama 作为翻译 LLM Provider，支持本地部署的开源模型；默认 endpoint `http://localhost:11434`，默认模型 `qwen3:1.7b`
- **激活状态栏**：配置页面顶部新增激活列表（activation bar），显示所有已配置引擎的激活开关

### Changed
- **翻译引擎默认行为**：所有翻译引擎默认不激活，用户需手动激活；修复 deeplx/ollama 等有 configFields 的 keyless 引擎无法展开配置的问题
- **LLM 翻译引擎**：必须先测试连通才能保存配置（防止无效 API Key 保存）；提示词默认文本以浅色显示，输入框留空可更改
- **LLM Provider 管理**：允许删除所有 LLM provider（包括最后一个），删最后一个时重置为空状态

### Fixed
- 修复 LLM 翻译引擎删除失败（`api.delete` 缺少 Content-Type 头）
- 首页微软词典字样优化（未配置时显示"有道词典默认"而非"未配置"）
- 修复 `_computeConfigured` 对 keyless 但有 configFields 引擎的错误判断

---

## [1.1.0] - 2026-06-23

### Added
- **提示词模板编辑模块**：在 `/config.html` 新增"提示词模板"卡片组，支持在线编辑三个 LLM 提示词（`analyzeQuestion` / `analyzePassage` / `analyzeSentence`）
  - 每个模板卡片内含可折叠的默认模板预览、可编辑 textarea、占位符 chip 列表
  - 占位符在编辑时以 chip 形式可视化（如 `${sentence}`），鼠标悬停显示含义
  - 顶部"恢复默认"按钮单卡片清空，底部"全部恢复默认"按钮一键清空三个
  - 留空（trim 后为空）保存即视为恢复默认，无需删除字段
- **后端提示词管理 API**：
  - `GET /api/config/prompts` 返回每个提示词的 `default`（带示例 context 渲染）、`current`（用户已保存的覆盖）、`placeholders[]` 文档
  - `POST /api/config/prompts` 接受 `{ prompts: { analyzeQuestion?, analyzePassage?, analyzeSentence? } }`，仅允许三个已知 key
- **提示词覆盖运行时注入**：`buildPrompt(name, ctx, overrides)` 优先使用用户模板（支持 `${name}` 与 `${ctx.name}` 两种占位符语法），未配置时回退默认；LLM 路由 `/api/llm/analyze-*` 三处调用全部接入
- **纯文本输出高亮**：在 `#llm-output` 渲染前对纯文本做轻量结构化高亮（不引入 Markdown 库），用 `<span>` 包裹：
  - 编号项 `1.` `2、` `（3）` `(4)` → 蓝色加粗
  - `【标签】` → 紫色圆角标签
  - 关键短语（参考答案、句子主干、关键语法点、文章主旨等 13 个）→ 粉色虚线下划线
  - 残留的 `**` / `*` 强调符号 → 黄色背景 span，吞掉裸 Markdown 字符
- **占位符 chip 样式**：`.chip` 类用于配置页占位符可视化（深浅双模式）

### Changed
- **默认提示词禁用 Markdown**：三个默认模板末尾统一追加"请直接输出纯文本内容，不要使用 Markdown 语法如 **加粗**、# 标题、- 列表、代码块、链接等；用阿拉伯数字编号和换行来组织段落结构"约束，从源头避免前端出现裸符号
- **提示词模块代码组织**：`server/llm/prompts.js` 将原内联箭头函数改为命名函数声明，便于文档化、复用与单测
- **配置存储结构**：`data/config.json` 新增 `prompts` 字段，与 `llm` / `msTranslator` / `providers` 并列；`saveConfig` / `switchProvider` / `deleteProvider` 全部在写盘时保留该字段，互不覆盖
- **`#llm-output` 容器样式**：padding 由 `p-3` 调整为 `p-4`，新增 `prose-llm` 类（行距 1.75，自动换行）

### Fixed
- LLM 解析结果中的 `<script>` 等 HTML 标签经 `escapeHtml` 转义后作为纯文本展示，杜绝 XSS 注入
- 保存 LLM 凭据或切换 Provider 时不再清空已保存的提示词覆盖（此前 `switchProvider` / `deleteProvider` 重写 JSON 会丢字段，已修复）

### Security
- 前端输出仍保留 `escapeHtml` 作为第一道防线；高亮正则只匹配安全的数字 / 中文 / 特定关键字 / 强调符号，不会执行注入脚本

### Verified
- 8 个高亮单元测试用例：编号 / 中文编号 / `【标签】` / 关键字 / `**加粗**` / `*斜体*` / XSS 注入 / 真实 mock 输出 — 全部按预期包裹
- 端到端：保存自定义模板 → `data/config.json` 正确持久化（UTF-8 完整）→ LLM 路由使用 override → 保存 LLM 凭据后 `prompts` 字段仍保留

---

## [1.0.0] - 2026-06-22

### Added
- 项目初始化：考研英语学习网站 v1.0
- 1998-2025 英语一真题数据（29 套，1335 道客观题，1150+ 答案）
- 6 板块真题结构：完形填空 / 阅读 Text 1-4 / 新题型 / 翻译 / 写作 A / 写作 B
- LLM 阅读解析：题目解析 / 篇章分析 / 长难句拆解（9 个 OpenAI 兼容 Provider 预设）
- 划词翻译：有道词典 → FreeDict → Google Translate 降级；微软 Translator 可选增强
- 每日生词本：增删改查 + txt 导出（每词一行，兼容不背单词）
- 每日学习日志：阅读 / 复习 / 测验三类事件记录
- 多 Provider LLM 管理：9 个内置 Provider + 自定义；UI 切换 / 启用 / 编辑 / 删除
- 深色模式：跟随系统 + 手动切换 + localStorage 持久化
- 一键启动：`start.bat`（Windows）/ `start.sh`（macOS/Linux）
- Python 数据处理工具链：OCR 文本按年份拆分、LLM 规范化、合并审计
- API 文档：见 README 表格
- 完整 JSON 数据 schema：[docs/papers-schema.md](papers-schema.md)

[1.1.0]: #110---2026-06-23
[1.0.0]: #100---2026-06-22