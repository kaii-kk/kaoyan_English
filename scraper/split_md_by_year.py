# split_md_by_year.py: 把 MinerU markdown 合并文件按年份拆分
import re
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MD_DIR = os.path.join(ROOT, 'md')
OUT_DIR = os.path.join(ROOT, 'data', 'ocr_texts')

def split_md_file(filepath):
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    # 按一级标题匹配年份
    # 格式: "# 2010年全国硕士..." 或 "# 2010年..."
    year_pattern = re.compile(r'^# (\d{4})年.*$', re.MULTILINE)
    matches = list(year_pattern.finditer(content))

    if not matches:
        return {}

    papers = {}
    for i, m in enumerate(matches):
        year = m.group(1)
        start_pos = m.start()
        # 结束位置 = 下一个年份的开始位置（或文件末尾）
        end_pos = matches[i+1].start() if i+1 < len(matches) else len(content)
        text = content[start_pos:end_pos].strip()

        # 判断类型：英语一 or 统考
        exam_type = 'english1' if '（一）' in text[:200] or '英语(一)' in text[:200] or '英语（一）' in text[:200] else 'unified'
        exam_id = f'{year}-1' if exam_type == 'english1' else year

        papers[exam_id] = text

    return papers

def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    md_files = sorted(f for f in os.listdir(MD_DIR) if f.endswith('.md'))

    # 先收集所有 papers（同一年可能出现在多个文件，后来的覆盖前面的）
    all_papers = {}
    for fname in md_files:
        fp = os.path.join(MD_DIR, fname)
        papers = split_md_file(fp)
        print(f'{fname}: {len(papers)} years ({", ".join(papers.keys())})')
        all_papers.update(papers)

    # 写入
    for exam_id, text in all_papers.items():
        out_path = os.path.join(OUT_DIR, f'{exam_id}.md')
        with open(out_path, 'w', encoding='utf-8') as f:
            f.write(text)
        print(f'  {exam_id}: {len(text)} chars -> {os.path.basename(out_path)}')

    print(f'\nDone: {len(all_papers)} files')

if __name__ == '__main__':
    main()