# step3_merge.py: 合并 data/papers/*.json 为 data/papers.json + 审计
import json
import os
import glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAPERS_DIR = os.path.join(ROOT, 'data', 'papers')
SEED_FILE = os.path.join(ROOT, 'data', 'seed.json')
MASTER_FILE = os.path.join(ROOT, 'data', 'papers.json')

def audit_paper(paper):
    issues = []
    sections = paper.get('sections') or []
    exam_id = paper.get('id', '?')
    year = paper.get('year', 0)

    # 跳过示例文章
    if 'sample' in (exam_id or '').lower():
        return []

    sections_by_kind = {}
    for s in sections:
        sections_by_kind.setdefault(s['kind'], []).append(s)

    # 历年真题结构差异：
    # 1998-2001: 完形10题, 阅读5 Text×4题, 翻译, 写作
    # 2002-2004: 完形20题, 阅读4 Text×5题, 翻译, 写作 (Part B 可选)
    # 2005+: 完形20题, 阅读4 Text×5题, 新题型, 翻译, 写作A+B
    cloze_qs = 10 if year <= 2001 else 20
    reading_texts = 5 if year <= 2001 else 4
    reading_qs_per_text = 4 if year <= 2001 else 5
    expect_newtype = year >= 2005
    expect_writing_a = year >= 2005
    expect_writing_b = True

    # 完形
    cloze = sections_by_kind.get('cloze', [])
    if not cloze:
        issues.append(f'{exam_id}: 缺失完形填空')
    else:
        qs = cloze[0].get('questions') or []
        if len(qs) < cloze_qs:
            issues.append(f'{exam_id}: 完形{len(qs)}题（应有{cloze_qs}题）')

    # 阅读
    reading = sections_by_kind.get('reading', [])
    if not reading:
        issues.append(f'{exam_id}: 缺失阅读')
    else:
        subs = reading[0].get('subtexts') or []
        if len(subs) != reading_texts:
            issues.append(f'{exam_id}: 阅读{len(subs)}Text（应有{reading_texts}Text）')
        for sub in subs:
            qs = sub.get('questions') or []
            if len(qs) != reading_qs_per_text:
                issues.append(f'{exam_id}: {sub["title"]}{len(qs)}题（应有{reading_qs_per_text}题）')

    # 新题型（2005+）
    nts = sections_by_kind.get('newtype', [])
    if expect_newtype and (not nts or len(nts[0].get('questions') or []) < 5):
        issues.append(f'{exam_id}: 新题型缺失或不足5题')

    # 写作
    wa = sections_by_kind.get('writing_a', [])
    wb = sections_by_kind.get('writing_b', [])
    if expect_writing_a and not wa:
        issues.append(f'{exam_id}: 缺失写作A')
    if expect_writing_b and not wb:
        issues.append(f'{exam_id}: 缺失写作B')

    return issues

def main():
    all_papers = []
    json_files = glob.glob(os.path.join(PAPERS_DIR, '*.json'))
    # 排除 sample
    json_files = [f for f in json_files if not os.path.basename(f).startswith('sample')]

    for fp in sorted(json_files):
        with open(fp, 'r', encoding='utf-8') as f:
            paper = json.load(f)
        all_papers.append(paper)

    # 合并 seed
    if os.path.exists(SEED_FILE):
        with open(SEED_FILE, 'r', encoding='utf-8') as f:
            seed = json.load(f)
            seed_papers = seed.get('papers') or []
            existing_ids = {p['id'] for p in all_papers}
            for sp in seed_papers:
                if sp['id'] not in existing_ids:
                    all_papers.append(sp)

    all_papers.sort(key=lambda p: (p.get('year', 0), p.get('id', '')))

    # 审计
    print('=== Audit ===')
    total_issues = 0
    for paper in all_papers:
        issues = audit_paper(paper)
        if issues:
            for i in issues:
                print(f'  [FAIL] {i}')
            total_issues += len(issues)
        else:
            print(f'  [OK] {paper.get("id", "?")}')

    # 统计
    total_q = 0
    total_a = 0
    for paper in all_papers:
        for s in paper.get('sections') or []:
            if s['kind'] == 'reading':
                for sub in s.get('subtexts') or []:
                    for q in sub.get('questions') or []:
                        total_q += 1
                        if q.get('answer'): total_a += 1
            else:
                for q in s.get('questions') or []:
                    total_q += 1
                    if q.get('answer'): total_a += 1

    print(f'\n=== Summary ===')
    print(f'Papers: {len(all_papers)}')
    print(f'Questions: {total_q}, Answered: {total_a} ({total_a/max(1,total_q)*100:.0f}%)')
    print(f'Issues: {total_issues}')

    # 保存
    with open(MASTER_FILE, 'w', encoding='utf-8') as f:
        json.dump({'papers': all_papers}, f, ensure_ascii=False, indent=2)
    print(f'\nSaved: {MASTER_FILE} ({len(all_papers)} papers)')

if __name__ == '__main__':
    main()