# step2_normalize_llm.py: 利用 DeepSeek V4 Flash 将 OCR 文本规范化为标准 schema JSON
#
# 用法:
#   python normalize_llm.py                      # 处理 data/ocr_texts/ 下所有 txt
#   python normalize_llm.py --year 2017          # 仅处理一年
#   python normalize_llm.py --dry-run            # 仅打印 prompt 长度，不实际调用 LLM
#
# 环境变量: DEEPSEEK_KEY (默认从 data/config.json 读取)
#
import json
import os
import sys
import time
import argparse

from openai import OpenAI

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OCR_DIR = os.path.join(ROOT, 'data', 'ocr_texts')  # 优先 .md，其次 .txt
OUT_DIR = os.path.join(ROOT, 'data', 'papers')
ANSWERS_FILE = os.path.join(ROOT, 'data', 'answers.json')
CONFIG_FILE = os.path.join(ROOT, 'data', 'config.json')

SCHEMA_PROMPT = r"""你是一个考研英语真题解析器。OCR 扫描了历年英语试卷，请提取内容并输出严格 JSON。

## 输出 Schema
{
  "id": "2017-1",
  "year": 2017,
  "examType": "english1",
  "title": "2017年考研英语一",
  "sections": [
    {
      "kind": "cloze",
      "title": "完形填空",
      "passage": "原文（保留空号占位符 __1__ __5__ 等）",
      "questions": [
        { "num": 1, "stem": "", "options": ["A选项", "B选项", "C选项", "D选项"], "answer": "B" },
        ...共20题
      ]
    },
    {
      "kind": "reading",
      "title": "阅读理解 Part A",
      "subtexts": [
        {
          "title": "Text 1",
          "passage": "原文",
          "questions": [
            { "num": 21, "stem": "题干", "options": ["A","B","C","D"], "answer": "B" },
            ...共5题
          ]
        },
        ...共4个 Text
      ]
    },
    {
      "kind": "newtype",
      "title": "新题型",
      "passage": "选项段落文本（如有）",
      "questions": [
        { "num": 41, "stem": "题干（通常为 Directions 描述）", "options": ["段落A","段落B",...], "answer": "D" },
        ...共5题
      ]
    },
    {
      "kind": "translation",
      "title": "翻译",
      "passage": "待翻译英文原文",
      "questions": [
        { "num": 46, "stem": "句子1原文" },
        ...共5句
      ]
    },
    {
      "kind": "writing_a",
      "title": "写作 A（小作文）",
      "prompt": "题目要求"
    },
    {
      "kind": "writing_b",
      "title": "写作 B（大作文）",
      "prompt": "题目要求"
    }
  ]
}

## Section 识别规则
- "Section I" / "Use of English" → 完形填空 (cloze, 题号1-20)
- "Section II" / "Reading Comprehension" + Part A → 阅读理解 (reading, Text 1-4, 题号21-40)
- "Section II" + Part B → 新题型 (newtype, 题号41-45)
- "Section II" + Part C → 翻译 (translation, 题号46-50)
- "Section III" / "Writing" + Part A → 写作A (writing_a)
- "Section III" / "Writing" + Part B → 写作B (writing_b)

## 注意事项
1. 完形填空 passage 保留空号占位符（如 __1__、__5__），options 应从 OCR 文本中的 "[A] xxx [B] xxx [C] xxx [D] xxx" 行提取
2. 阅读理解按 Text 1-4 切分为 subtexts，每篇 5 题（21-25, 26-30, 31-35, 36-40）
3. 新题型选项为长段落文本（[A]段落～[G]段落），需完整提取
4. 翻译按段落按句号切分为 5 句，编号 46-50
5. 写作按 Part A（应用文）/ Part B（图表作文）切分
6. 忽略"考生注意事项"、"绝密★启用前"、分数栏等无关内容
7. OCR 噪音修复：解析不了的字符（如 "[q"）替换为 "[C]"
- 请勿在 JSON 内部使用未转义的双引号。英文原文中的引号用单引号或反斜杠转义
- 直接输出 JSON 对象，不要用 ``` 包裹，不要任何解释文字"""

META_PROMPT = """## 当前试卷
年份：{year}年{exam_type}
文件ID：{id}

## 已准备的标准答案（请填入对应的 question.answer 字段）
{answers_text}

## OCR 文本如下
{ocr_text}

请输出符合 Schema 的 JSON 文件。直接输出 JSON，不要用 ```json``` 包裹，不要任何其他文字。"""

def get_api_key():
    # 1. 环境变量
    key = os.environ.get('DEEPSEEK_KEY') or os.environ.get('OPENAI_API_KEY')
    if key:
        return key
    # 2. 从项目 config.json 读取
    try:
        with open(CONFIG_FILE, 'r', encoding='utf-8') as f:
            cfg = json.load(f)
            llm = cfg.get('llm', {})
            if llm.get('apiKey'):
                return llm['apiKey']
    except Exception:
        pass
    print('错误: 未找到 DeepSeek API Key。请设置环境变量 DEEPSEEK_KEY 或配置 data/config.json')
    sys.exit(1)

def load_answers():
    try:
        with open(ANSWERS_FILE, 'r', encoding='utf-8') as f:
            raw = json.load(f)
        result = {}
        for year, sections in raw.items():
            flat = {}
            sec1 = sections.get('Section_I_Use_of_English', {})
            if isinstance(sec1, dict):
                for num, ans in sec1.items():
                    if isinstance(ans, str) and len(ans) == 1:
                        flat[int(num)] = ans
            part_a = sections.get('Section_II_Reading_Comprehension', {}).get('Part_A', {})
            if isinstance(part_a, dict):
                for text_key, questions in part_a.items():
                    if isinstance(questions, dict):
                        for num, ans in questions.items():
                            if isinstance(ans, str) and len(ans) == 1:
                                flat[int(num)] = ans
            part_b = sections.get('Section_II_Reading_Comprehension', {}).get('Part_B', {})
            if isinstance(part_b, dict):
                for num, ans in part_b.items():
                    if isinstance(ans, str) and len(ans) == 1:
                        flat[int(num)] = ans
            result[year] = flat
        return result
    except Exception as e:
        print(f'警告: 加载答案失败 ({e})，将不填入答案')
        return {}

def validate_schema(paper):
    issues = []
    sections = paper.get('sections') or []

    cloze = next((s for s in sections if s['kind'] == 'cloze'), None)
    if not cloze:
        issues.append('缺失完形填空')
    elif len(cloze.get('questions') or []) != 20:
        issues.append(f"完形应有20题，实际{len(cloze['questions'])}")

    reading = next((s for s in sections if s['kind'] == 'reading'), None)
    if not reading:
        issues.append('缺失阅读理解')
    else:
        subs = reading.get('subtexts') or []
        if len(subs) != 4:
            issues.append(f"阅读应有4个Text，实际{len(subs)}")
        rq = [q for sub in subs for q in (sub.get('questions') or [])]
        if len(rq) != 20:
            issues.append(f"阅读应有20题，实际{len(rq)}")

    newtype = next((s for s in sections if s['kind'] == 'newtype'), None)
    if newtype and len(newtype.get('questions') or []) < 5:
        issues.append(f"新题型应有5题，实际{len(newtype['questions'])}")

    return issues

def normalize_one(exam_id, ocr_text, answers_map, client, model='deepseek-v4-flash'):
    # 解析年份和类型
    parts = exam_id.split('-')
    year = parts[0]
    exam_type = 'english1' if len(parts) > 1 else 'unified'
    type_names = {'english1': '英语一', 'unified': '英语（统考）'}

    # 构建答案文本
    year_answers = answers_map.get(year, {})
    if year_answers:
        ans_lines = [f'{num}: {ans}' for num, ans in sorted(year_answers.items())]
        ans_text = '{\n  ' + ',\n  '.join(ans_lines) + '\n}'
    else:
        ans_text = '(无答案)'

    user_content = META_PROMPT.format(
        year=year,
        exam_type=type_names.get(exam_type, exam_type),
        id=exam_id,
        answers_text=ans_text,
        ocr_text=ocr_text,
    )

    messages = [
        {'role': 'system', 'content': SCHEMA_PROMPT},
        {'role': 'user', 'content': user_content},
    ]

    # 重试 3 次
    for attempt in range(3):
        try:
            resp = client.chat.completions.create(
                model=model,
                messages=messages,
                temperature=0.0,
                max_tokens=16384,
            )
            raw = resp.choices[0].message.content.strip()

            # Try parsing directly
            paper = None
            try:
                paper = json.loads(raw)
            except json.JSONDecodeError:
                # Aggressive fix: extract JSON block and repair common issues
                fixed = raw
                # Strip markdown
                if fixed.startswith('```json\n'): fixed = fixed[8:]
                elif fixed.startswith('```\n'): fixed = fixed[4:]
                elif fixed.startswith('```'): fixed = fixed[3:]
                if fixed.endswith('\n```'): fixed = fixed[:-4]
                elif fixed.endswith('```'): fixed = fixed[:-3]
                fixed = fixed.strip()
                # Find first { and matching }
                if fixed and fixed[0] != '{':
                    idx = fixed.find('{')
                    if idx >= 0: fixed = fixed[idx:]
                # Repair unterminated strings (replace line-breaking text issues)
                # Try json5-style parsing: replace \n inside string values
                try:
                    paper = json.loads(fixed)
                except json.JSONDecodeError:
                    pass

            if not paper:
                # Last resort: try to parse with ast.literal_eval or simplified repair
                # Common pattern: unescaped quotes in passage text
                # Replace " that appear inside passage values with \"
                import re as _re
                foo_clean = _re.sub(r'(?<=[a-zA-Z,;])\s*"(?=[a-z])', "'", fixed)
                foo_clean = _re.sub(r'"(?=[a-zA-Z][a-z])', "'", foo_clean)
                try:
                    paper = json.loads(foo_clean)
                except json.JSONDecodeError:
                    if attempt < 2:
                        lines = raw.split('\n')
                        err_line = json.JSONDecodeError.errno if hasattr(json.JSONDecodeError, 'errno') else 0
                        err_msg = 'Failed to parse the JSON. Common issues: unescaped double quotes inside text values, trailing commas, missing closing braces.'
                        snippet = '\n'.join(lines[:60])
                        messages.append({'role': 'assistant', 'content': snippet})
                        messages.append({'role': 'user', 'content': f'JSON parse FAILED: {err_msg}. Please fix: 1) escape ALL double quotes inside text values with backslash. 2) ensure all braces match. Output valid JSON only.'})
                        print(f'    [RETRY {attempt+2}] fixing JSON...')
                        time.sleep(1)
                        continue
                    print(f'    [WARN] could not parse JSON after 3 attempts')
                    return None

            # 基础验证
            if not isinstance(paper, dict):
                raise ValueError('Not a JSON object')
            if 'sections' not in paper:
                raise ValueError('Missing sections')

            issues = validate_schema(paper)
            if issues:
                if attempt < 2:
                    # 把错误反馈给 LLM 修正
                    err_msg = '上一个输出的 JSON 有以下问题：\n' + '\n'.join(f'- {i}' for i in issues) + '\n请修正后重新输出。'
                    messages.append({'role': 'assistant', 'content': raw})
                    messages.append({'role': 'user', 'content': err_msg})
                    continue
                else:
                    print(f'    [WARN] still {len(issues)} issues (max retries)')
                    for i in issues:
                        print(f'       - {i}')

            return paper

        except json.JSONDecodeError as e:
            err_line = e.lineno
            err_col = e.colno
            err_msg = e.msg
            # 尝试提取出错附近的行
            lines = (raw if 'raw' in dir() else '').split('\n')
            context = '\n'.join(lines[max(0, err_line-3):min(len(lines), err_line+2)])
            print(f'    JSON error at line {err_line}, col {err_col}: {err_msg}')
            print(f'    Context: {context[:300]}')
            if attempt < 2:
                messages.append({'role': 'assistant', 'content': raw if 'raw' in dir() else '(empty)'})
                messages.append({'role': 'user', 'content': f'JSON parse error at line {err_line}, column {err_col}: {err_msg}. The problematic area is:\n{context}\n\nPlease fix and output a valid JSON with no trailing commas and all required fields.'})
            time.sleep(2)
        except Exception as e:
            print(f'    调用失败 (attempt {attempt+1}): {e}')
            time.sleep(3)

    print(f'    3 次重试全部失败，返回空数据')
    return None

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--year', type=str)
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--concurrency', type=int, default=3)
    parser.add_argument('--provider', type=str, default='deepseek')
    parser.add_argument('--model', type=str, default='')
    args = parser.parse_args()

    api_key = get_api_key()
    client = OpenAI(base_url='https://api.deepseek.com/v1', api_key=api_key)
    answers_map = load_answers()

    # 收集所有 input 文件（优先 .md，其次 .txt）
    all_files = sorted(f for f in os.listdir(OCR_DIR) if f.endswith('.md') or f.endswith('.txt'))
    if not all_files:
        print(f'error: no .md or .txt files found in {OCR_DIR}')
        return
    if args.year:
        all_files = [f for f in all_files if f.startswith(str(args.year))]
    if not all_files:
        print(f'warn: year {args.year} not found')
        return

    # 构建任务列表
    tasks = []
    for fname in all_files:
        exam_id = fname.rsplit('.', 1)[0]
        filepath = os.path.join(OCR_DIR, fname)
        with open(filepath, 'r', encoding='utf-8') as f:
            ocr_text = f.read()
        tasks.append((exam_id, ocr_text))

    print(f'Processing {len(tasks)} papers with concurrency={args.concurrency} ...')
    os.makedirs(OUT_DIR, exist_ok=True)

    results = []
    from concurrent.futures import ThreadPoolExecutor, as_completed

    with ThreadPoolExecutor(max_workers=args.concurrency) as executor:
        futures = {}
        for exam_id, ocr_text in tasks:
            provider_info = {'model': args.model} if args.model else None
            fut = executor.submit(process_one, exam_id, ocr_text, answers_map, api_key, provider_info)

        for fut in as_completed(futures):
            exam_id = futures[fut]
            try:
                paper = fut.result()
                if paper:
                    out_path = os.path.join(OUT_DIR, f'{exam_id}.json')
                    with open(out_path, 'w', encoding='utf-8') as f:
                        json.dump(paper, f, ensure_ascii=False, indent=2)
                    results.append((exam_id, True))
                else:
                    results.append((exam_id, False))
            except Exception as e:
                print(f'  [{exam_id}] FAIL: {e}')
                results.append((exam_id, False))

    ok = sum(1 for _, s in results if s)
    print(f'\nDone: {ok}/{len(results)} papers completed')

def process_one(exam_id, ocr_text, answers_map, api_key, provider=None):
    base_url = 'https://api.deepseek.com/v1'
    api_key_str = api_key
    if isinstance(api_key, dict):
        base_url = api_key.get('baseUrl', base_url)
        api_key_str = api_key.get('key', api_key)
    client = OpenAI(base_url=base_url, api_key=api_key_str)
    if provider:
        model = provider.get('model', 'deepseek-v4-flash')
    else:
        model = 'deepseek-v4-flash'
    input_tokens_est = len(SCHEMA_PROMPT) + len(ocr_text)
    print(f'  [{exam_id}] start ~{input_tokens_est // 4} tokens')
    paper = normalize_one(exam_id, ocr_text, answers_map, client, model)
    if paper:
        paper.setdefault('id', exam_id)
        paper.setdefault('year', int(exam_id.split('-')[0]))
        paper.setdefault('examType', 'english1' if '-' in exam_id else 'unified')
        paper.setdefault('title', f'{paper["year"]}年考研{("英语一" if "-" in exam_id else "英语（统考）")}')
        paper.setdefault('sourceUrl', f'https://pastpapers.cn/paper/{exam_id}')
        paper.setdefault('pdfUrl', None)
        print(f'  [{exam_id}] OK')
    else:
        print(f'  [{exam_id}] FAIL')
    return paper

if __name__ == '__main__':
    main()