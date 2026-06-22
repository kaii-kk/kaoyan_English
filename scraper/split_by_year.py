# step1_split.py: 将 miningU OCR Layout JSON 按年份拆分为独立 txt 文件
#
# 输入: json/*.json (raw OCR)
# 输出: data/ocr_texts/{id}.txt
#
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(__file__))
JSON_DIR = os.path.join(ROOT, 'json')
OUT_DIR = os.path.join(ROOT, 'data', 'ocr_texts')

# 年份×文件映射
FILE_MAP = [
    {'file': '2010-2025-english1-exam.json', 'years': list(range(2010, 2026)), 'type': 'english1', 'prefix': '考研英语一'},
    {'file': '1998-2009-unified-exam.json',    'years': list(range(1998, 2010)), 'type': 'unified',  'prefix': '考研英语（统考）'},
    {'file': '2024-english1-exam.json',          'years': [2024],                  'type': 'english1', 'prefix': '考研英语一'},
    {'file': '2025-english1-exam.json',          'years': [2025],                  'type': 'english1', 'prefix': '考研英语一'},
    {'file': '2023-english1-exam.json',          'years': [2023],                  'type': 'english1', 'prefix': '考研英语一'},
    {'file': '2019-english1-exam-new.json',      'years': [2019],                  'type': 'english1', 'prefix': '考研英语一'},
]

def block_text(block):
    lines = block.get('lines') or []
    return '\n'.join(sp.get('content', '') for l in lines for sp in (l.get('spans') or []))

def find_year_pages(pdf_info, years):
    year_pages = {str(y): [] for y in years}
    page_to_year = {}

    for pi, page in enumerate(pdf_info):
        for block in page.get('preproc_blocks') or []:
            if block.get('type') != 'title':
                continue
            txt = block_text(block)
            for y in years:
                if str(y) in txt and any(kw in txt for kw in ['考研', '硕士', '研究生', '招生']):
                    page_to_year[pi] = y
                    year_pages[str(y)].append(pi)
                    break

    sorted_years = sorted(years)
    active_year = str(sorted_years[0])
    for pi in range(len(pdf_info)):
        if pi in page_to_year:
            active_year = str(page_to_year[pi])
        if pi not in year_pages[active_year]:
            year_pages[active_year].append(pi)

    for k in year_pages:
        year_pages[k].sort()
    return year_pages

def process_file(fm):
    fp = os.path.join(JSON_DIR, fm['file'])
    if not os.path.exists(fp):
        print(f'  SKIP {fm["file"]} (not found)')
        return {}

    with open(fp, 'r', encoding='utf-8') as f:
        raw = json.load(f)

    pdf_info = raw.get('pdf_info') or []
    year_pages = find_year_pages(pdf_info, fm['years'])
    papers = {}

    for y_str, page_idx in year_pages.items():
        year = int(y_str)
        exam_id = f'{y_str}-1' if fm['type'] == 'english1' else y_str
        lines = []
        lines.append(f'[PAPER] {year}年{fm["prefix"]}')
        lines.append('')

        for pi in page_idx:
            page = pdf_info[pi]
            blocks = page.get('preproc_blocks') or []
            # 跳过考生注意事项页
            has_note = any('考生注意事项' in block_text(b) for b in blocks if b.get('type') == 'title')

            for block in blocks:
                if has_note and block.get('type') == 'title':
                    continue
                kind = block.get('type', 'text')
                if kind in ('header', 'footer', 'image', 'figure'):
                    continue
                txt = block_text(block)
                if not txt.strip():
                    continue

                # 子块：list / table
                if kind == 'list':
                    for sub in block.get('blocks') or []:
                        st = block_text(sub).strip()
                        if st:
                            lines.append(f'[ITEM] {st}')
                    continue
                if kind == 'table':
                    for sub in block.get('blocks') or []:
                        st = block_text(sub).strip()
                        if st:
                            lines.append(f'[{sub.get("type", "text").upper()}] {st}')
                    continue

                # 标注 block 类型（对 LLM 友好的格式）
                prefix = kind.upper()
                lines.append(f'[{prefix}] {txt}')

        out_text = '\n'.join(lines)
        papers[exam_id] = out_text

    return papers

def main():
    os.makedirs(OUT_DIR, exist_ok=True)

    for fm in FILE_MAP:
        print(f'Processing {fm["file"]} ...')
        papers = process_file(fm)
        for exam_id, text in papers.items():
            out_path = os.path.join(OUT_DIR, f'{exam_id}.txt')
            with open(out_path, 'w', encoding='utf-8') as f:
                f.write(text)
            print(f'  {exam_id}: {len(text)} chars -> {os.path.basename(out_path)}')

    # Count all files
    all_files = os.listdir(OUT_DIR)
    print(f'\nDone: {len(all_files)} text files in {OUT_DIR}')

if __name__ == '__main__':
    main()