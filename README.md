# 考研英语学习网站

本地运行的考研英语备考网站：1998-2026 英语一真题 + 大模型阅读解析 + 划词词典与生词本 + 每日学习日志 + **作文辅助（多轮对话）** + **答案高亮切换**。

> v2.0.0 新增：完型/阅读答案高亮开关 · AI辅助面板重构（导航栏呼起/双击切换/左下角定位）· 选项标签去重

- **后端**：Node.js (Express) + Python 工具链
- **前端**：原生 HTML + Tailwind CDN
- **数据**：JSON 文件存储（真题 / 生词本 / 日志）
- **LLM 规范化**：Python + OpenAI SDK（DeepSeek / MiniMax 等）
- **划词翻译**：有道词典 + FreeDict + Google Translate 降级
- **生词本**：符合不背单词等背单词软件的生词本导入规则

## 目录结构

```
English/
├── server/              # Node.js 后端（运行时）
│   ├── index.js         # Express 入口
│   ├── config.js        # 配置管理（LLM Key / 词典 Key）
│   ├── routes/          # API 路由
│   ├── llm/             # LLM provider + prompts
│   ├── dict/            # 词典查找（有道/FreeDict/Google/微软）
│   └── store/           # JSON 文件读写
├── scraper/             # 数据处理工具
│   ├── split_md_by_year.py   # MD 合并文件按年份拆分
│   ├── split_by_year.py      # OCR JSON 按年份拆分
│   ├── normalize_llm.py      # LLM 规范化（DeepSeek V4 Flash / MiniMax）
│   └── merge_papers.py       # 合并 + schema 审计
├── frontend/static/     # 原生 HTML 前端
│   ├── index.html       # 真题目录
│   ├── paper.html       # 真题阅读（划词+LLM面板）
│   ├── config.html      # LLM & 词典配置
│   ├── wordbook.html    # 每日生词本 + txt 导出
│   ├── log.html         # 每日学习日志
│   ├── essay.html       # 作文辅助（多轮对话）
│   └── js/essay.js      # 作文辅助前端逻辑
├── data/                # JSON 数据
│   ├── papers.json      # 汇总索引
│   ├── answers.json     # 客观题答案
│   └── seed.json        # 示例文章
├── docs/                # 文档
│   ├── papers-schema.md # 真题 JSON schema 规范
│   └── CHANGELOG.md     # 版本更新日志
├── start.bat / start.sh # 一键启动脚本
└── .env.example         # 可选环境变量
```

## 部署与运行

### 前置

- **Node.js 18+**（运行时）
- **Python 3.10+**（数据工具，非必须）
- **npm** + claude-code CLI

### 一键启动（推荐）

Windows 双击项目根目录的 `start.bat`，macOS/Linux 执行 `bash start.sh`。

脚本自动：检查 Node → 安装依赖 → 启动服务 → 打开浏览器。
默认端口 **8741**。

### 手动启动

```bash
cd server && npm install && npm start       # http://localhost:8741
```

打开 `/config.html` 配置 LLM 和词典 Key。

## Docker 部署

运行时仅依赖 Node.js，可一键容器化。镜像使用国内加速源（阿里云）；scraper（Python 工具链）不进入镜像，只在宿主机上跑一次生成 `data/papers.json`，再随数据卷挂入容器。

### 一键启动

```bash
# 1. 首次准备数据（仅一次，需要 Python 3.10+）
python3 scraper/scrape.py    # 或 git pull 已包含 data/ 的 release 直接跳过

# 2. 启动
docker compose up -d

# 3. 打开 http://localhost:8741
```

`./data` 目录通过 volume 挂载到容器的 `/app/data`，配置 / 生词本 / 学习日志都会持久化到宿主机。

### 自定义镜像源

Dockerfile 默认使用阿里云镜像。如需切回官方源：

```dockerfile
# 把 FROM 行改为
FROM node:20-alpine
```

两处（deps 阶段与 runtime 阶段）都要改。

### 常用命令

```bash
docker compose logs -f app         # 跟踪日志
docker compose restart app         # 重启
docker compose down                # 停止并保留数据卷
docker compose down -v             # 停止并删除数据卷（谨慎！）
docker compose up -d --build       # 重新构建镜像后启动
```

### 平台备注

- **Windows 11 + Docker Desktop**：WSL2 后端，volume 性能良好。
- **Linux 服务器**：直接装 Docker Engine 即可。
- **群晖 / 威联通 NAS**：使用 Container Manager 或 docker-compose 插件，注意 `TZ=Asia/Shanghai` 容器时区已设置。

## LLM 配置

9 个内置 Provider（OpenAI 兼容格式）：DeepSeek / OpenAI / Moonshot / 智谱 AI / 通义千问 / 腾讯混元 / MiniMax / 百川 / 自定义。

在 `/config.html` 中选择 Provider，填写 API Key 即可启用。未配置时 LLM 走 Mock。

### 提示词模板（v1.1+）

`/config.html` 同时提供"提示词模板"模块，可在线编辑 LLM 提示词，覆盖默认模板。留空即恢复默认；可用 `${变量名}` 引用占位符（chip 可视化）。

作文辅助有独立的 3 个结构化提示词（题目解析 / 范文解析 / 润色修改），在 `/config.html` 的作文辅助区域配置。提示词按钮发送时气泡仅显示用户原始输入，完整模板隐式发送给 LLM，支持多轮对话上下文。详见 [CHANGELOG](docs/CHANGELOG.md)。

### LLM 输出渲染

解析结果使用纯文本展示，禁用 Markdown 语法；前端自动高亮编号项（`1.` / `（1）`）、`【标签】`、关键短语与残留的 `**` 强调符号。

## 词典（划词翻译）

多源翻译引擎，支持 30+ provider（Google / DeepL / 百度 / 火山引擎 / 腾讯云等），
参考 [zotero-pdf-translate](https://github.com/windingwind/zotero-pdf-translate) 的降级策略设计：
有道词典（中文释义）→ FreeDict（英文释义）→ Google Translate（翻译）。
微软 Translator 可选填 Key 增强；支持 Ollama 本地模型。

## 真题数据 Pipeline

### 现状

- 覆盖 **1998-2025 英语一**，29 套真题，**1335 道客观题**，1150+ 已填入标准答案
- JSON 格式符合 [papers-schema.md](docs/papers-schema.md) 规范
- 6 板块结构：完形填空 / 阅读 Text 1-4 / 新题型 / 翻译 / 写作 A / 写作 B

### 从 OCR 到结构化 JSON

```
原始 PDF
  → miningU OCR → Markdown ({year}.md)
  → split_md_by_year.py → data/ocr_texts/{exam_id}.md
  → normalize_llm.py --year {YEAR} → data/papers/{exam_id}.json
  → merge_papers.py → data/papers.json
```

### LLM 规范化（normalize_llm.py）

```bash
# 单篇
python normalize_llm.py --year=2017

# 全量（并发3）
python normalize_llm.py --concurrency=3

# DRY RUN（仅估算 token）
python normalize_llm.py --dry-run
```

使用 DeepSeek V4 Flash（默认），热替换 Provider 时传 `--provider=<provider>` 和 `--model=<model>`。

### 审计

```bash
python merge_papers.py    # 输出每篇的 schema 完整性报告
```

历年真题结构差异：
- 1998-2001：完形 10 题，阅读 5 Text × 4 题
- 2002-2004：完形 20 题，阅读 4 Text × 5 题
- 2005+：完形 20 题，阅读 4 Text × 5 题，新题型 5 题，写作 A+B

## API 接口

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/papers` | 真题列表 |
| GET | `/api/papers/:id` | 真题详情 |
| POST | `/api/llm/analyze-question` | 题目解析 |
| POST | `/api/llm/analyze-passage` | 篇章分析 |
| POST | `/api/llm/analyze-sentence` | 长难句拆解 |
| GET | `/api/dict/lookup?word=` | 词典查词 |
| GET/POST/DELETE | `/api/wordbook` | 生词本管理 |
| GET | `/api/wordbook/export?date=` | txt 导出（每词一行）|
| GET/POST | `/api/study-log` | 学习日志 |
| GET | `/api/config` | LLM 配置（脱敏） |
| GET | `/api/config/llm-presets` | Provider 预设列表 |
| POST | `/api/config` | 保存配置 |
| POST | `/api/essay/continue` | 作文多轮对话 |
| GET | `/api/status` | 服务状态 |

## 技术栈

- **运行时**：Node.js Express + 原生 HTML + Tailwind CDN
- **数据**：JSON 文件（papers / wordbook / studylog）
- **LLM**：OpenAI 兼容 SDK（DeepSeek / MiniMax / OpenAI 等）
- **词典**：有道词典 API + dictionaryapi.dev + Google Translate
- **前端**：原生 HTML + CSS + JS，深色模式适配

## 免责声明

- 真题内容源于网络公开资料，仅供个人学习参考使用
- 文本经过 OCR（MinerU）识别与大模型规范化，可能存在错字、漏字、选项偏差等情况
- 请辩证看待解析结果，以官方出版物为准
- 本项目非商业用途，不提供版权内容的商业分发

## 致谢

- [MinerU](https://github.com/opendatalab/MinerU) — 提供免费的 OCR 识别能力
- [zotero-pdf-translate](https://github.com/windingwind/zotero-pdf-translate) — 多源翻译模块完整复刻，参考其 sentence-type provider 架构与降级策略
- 有道词典 - 提供免费的词典服务
- 真题内容源于网络，仅供个人学习参考
