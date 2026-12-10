"""配額分析：選題標籤組合 → scan JSON 子集 → guardian anchors JSON。

輸入為榜單 CSV、掃描 JSON 目錄與目標標籤清單。
輸出為使用者明確指定的新 JSON 檔，不覆寫現有檔案。

流程：
1. 讀 CSV，解析標籤（｜分隔），找出目標標籤交集書號。
2. 若交集為空，放寬為「任一命中」策略，並記錄原因。
3. 從 scan/ 目錄讀取命中的 scan JSON，取各錨點中位數。
4. 輸出 anchors JSON。

用法：
    python3 tools/quota_analysis.py <csv> <scan_dir> <tags> --out <json>

標籤以半形逗號分隔。
"""

import argparse
import csv
import json
import re
from pathlib import Path
from statistics import median
from collections import Counter


def parse_tags(s):
    return [t.strip() for t in re.split(r'[｜|]', s or '') if t.strip()]


def load_corpus(csv_path):
    book_tags = {}
    book_rows = {}
    with open(csv_path, encoding='utf-8-sig', newline='') as f:
        for r in csv.DictReader(f):
            bid = r['book_id'].strip()
            if not bid or bid in {'.', '..'} or '/' in bid or '\\' in bid:
                raise SystemExit('CSV 含無效的 book_id')
            book_tags[bid] = set(parse_tags(r.get('標籤', '')))
            book_rows[bid] = r
    return book_tags, book_rows


def find_books(book_tags, targets):
    """找出 target 交集；若為空回退為任一命中"""
    exact = [bid for bid, tags in book_tags.items()
             if all(t in tags for t in targets)]
    if exact:
        return exact, 'exact_intersection'

    pool = set()
    for t in targets:
        for bid, tags in book_tags.items():
            if t in tags:
                pool.add(bid)
    return sorted(pool), 'any_tag'


def read_scans(book_ids, scan_dir):
    scans = {}
    for bid in book_ids:
        sf = scan_dir / f'{bid}.json'
        if not sf.is_symlink() and sf.is_file():
            with open(sf, encoding='utf-8') as f:
                scans[bid] = json.load(f)
    return scans


def build_anchor(book_ids, scans, targets, strategy):
    # 整條曲線（2026-10-26）：章級原始點全部落盤，不壓中位。
    # 章級有章用章（chapters_detail），無章標記者退回書級中位（標註口徑）。
    curve_keys = ('chars', 'sent_mean', 'short_sent_pct', 'long_sent_pct',
                  'dlg_pct', 'dlg_line_pct', 'blank_ratio', 'explicit_density',
                  'le_per_para', 'emo_narration_per_10k', 'emo_dialogue_per_10k')
    pool = {k: [] for k in curve_keys}
    for s in scans.values():
        detail = s.get('chapters_detail') or []
        if detail:
            for c in detail:
                for k in curve_keys:
                    v = c.get(k)
                    if v is not None:
                        pool[k].append(v)
        else:
            fb = {'chars': s.get('ch_chars_median'),
                  'sent_mean': s.get('sent_mean_median'),
                  'short_sent_pct': s.get('short_sent_pct_median'),
                  'long_sent_pct': None,
                  'dlg_pct': s.get('dlg_pct_median'),
                  'dlg_line_pct': s.get('dlg_line_pct_median'),
                  'blank_ratio': s.get('blank_ratio_median'),
                  'explicit_density': s.get('explicit_density_median'),
                  'le_per_para': s.get('le_per_para_median'),
                  'emo_narration_per_10k': s.get('emo_narration_per_10k'),
                  'emo_dialogue_per_10k': None}
            for k, v in fb.items():
                if v is not None:
                    pool[k].append(v)
    by_chapter = any(pool[k] for k in curve_keys)

    def rnd(vals, nd=3):
        return [round(v, nd) for v in sorted(vals)]

    # 三段形狀（2026-10-26）：開頭/中段/結尾三段各鍵中位。bible 按形狀排點用。
    # 章級有 pos_pct 走位置三分；無位置退回全體中位（shape 為空）。
    shape = {}
    seg_points = {"head": {k: [] for k in curve_keys},
                  "mid": {k: [] for k in curve_keys},
                  "tail": {k: [] for k in curve_keys}}
    has_pos = False
    for s in scans.values():
        detail = s.get('chapters_detail') or []
        if not detail:
            continue
        n_ch = len(detail)
        for idx, c in enumerate(detail):
            p = c.get('pos_pct')
            if p is None:
                p = round((idx + 1) / max(1, n_ch), 3)
            has_pos = True
            seg = "head" if p < 0.33 else ("tail" if p >= 0.67 else "mid")
            for k in curve_keys:
                v = c.get(k)
                if v is not None:
                    seg_points[seg][k].append(v)
    if has_pos:
        for seg in ("head", "mid", "tail"):
            shape[seg] = {k: round(median(v), 3) if v else None
                          for k, v in seg_points[seg].items()}
            shape[seg]["n"] = len(seg_points[seg]['chars'])

    ch_chars = pool['chars'] or [s['ch_chars_median'] for s in scans.values()]
    sent_mean = pool['sent_mean']
    dlg_pct = pool['dlg_pct']
    dlg_line_pct = pool['dlg_line_pct']
    blank_ratio = pool['blank_ratio']
    short_sent_pct = pool['short_sent_pct']
    long_sent_pct = pool['long_sent_pct']
    le_per_para = pool['le_per_para']
    explicit_density = pool['explicit_density']
    hot_pct = [s['hot_pct'] for s in scans.values()]
    first_hot_pos_pct = [s['first_hot_pos_pct'] for s in scans.values()
                         if s.get('first_hot_pos_pct') is not None]
    emo_narration = pool['emo_narration_per_10k']
    pronoun_ta = [s['pronoun_ta_per_1k'] for s in scans.values()]
    books_with_hot = sum(1 for s in scans.values() if s.get('hot_chapters'))

    hook_total = Counter()
    for s in scans.values():
        for k, v in s.get('hook_counts', {}).items():
            hook_total[k] += v

    n = len(scans)
    n_points = sum(len(pool[k]) for k in curve_keys)
    dlg_line_m = round(median(dlg_line_pct), 3) if dlg_line_pct else 0.0

    anchor = {
        'meta': {
            'tags': targets,
            'strategy': strategy,
            'n_books': n,
            'n_points': n_points,
            'curve_unit': 'chapter' if by_chapter else 'book_median',
            'book_ids': sorted(book_ids),
            'note': '全點曲線；guardian 按分位定位，不按中位±寬容。'
                    '如輸入僅為免費章或試閱，不代表全書。'
        },
        # 全點（整條曲線）。guardian 用 percentile() 定位，不讀 median。
        'curve': {k: rnd(pool[k], 0 if k == 'chars' else 3) for k in curve_keys if pool[k]},
        # 三段形狀（開頭/中段/結尾中位；無位置信息時為空）。bible 按形狀排 style_curve 用。
        'shape': shape,
        'chapter': {'chars_median': int(median(ch_chars)) if ch_chars else None},
        'sentence': {
            'sent_mean_median': round(median(sent_mean), 1) if sent_mean else None,
            'sent_mean_range': ([round(min(sent_mean), 1),
                                 round(max(sent_mean), 1)]
                                if sent_mean else None),
            'short_sent_pct_median': (round(median(short_sent_pct), 3)
                                      if short_sent_pct else None),
            'long_sent_pct_median': (round(median(long_sent_pct), 3)
                                     if long_sent_pct else None),
            'le_per_para_median': (round(median(le_per_para), 2)
                                   if le_per_para else None),
        },
        'dialogue': {
            'dlg_pct_median': round(median(dlg_pct), 3) if dlg_pct else None,
            'dlg_line_pct_median': dlg_line_m,
        },
        'paragraph': {'blank_ratio_median': (round(median(blank_ratio), 2)
                                             if blank_ratio else None)},
        'explicit': {
            'density_median': (round(median(explicit_density), 2)
                               if explicit_density else None),
            'hot_ch_pct_median': round(median(hot_pct), 3) if hot_pct else None,
            'first_hot_pos_pct_median': (
                round(median(first_hot_pos_pct), 3)
                if first_hot_pos_pct else None),
            'books_with_hot': f'{books_with_hot}/{n}',
        },
        'emotion': {
            'emo_narration_per_10k_median': (round(median(emo_narration), 2)
                                            if emo_narration else None),
            'pronoun_ta_per_1k_median': (round(median(pronoun_ta), 1)
                                         if pronoun_ta else None),
        },
        'hook': {'distribution': dict(hook_total.most_common())},
        '句種': {
            '中敘述佔比_帶': [0.08, 0.25],
            '短敘述佔比_上限': 0.45,
            '對白行佔比_帶': [round(dlg_line_m - 0.08, 3),
                           round(dlg_line_m + 0.08, 3)],
            '短對白佔比_上限': 0.18,
            '中敘述數_下限': 2,
            '最長短句連段_上限': 12,
        },
    }
    return anchor


def main():
    parser = argparse.ArgumentParser(description='從掃描資料整理題材參考範圍')
    parser.add_argument('csv', type=Path)
    parser.add_argument('scan_dir', type=Path)
    parser.add_argument('tags', help='用半形逗號分隔')
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    csv_path, scan_dir = args.csv, args.scan_dir
    targets = [tag.strip() for tag in args.tags.split(',') if tag.strip()]
    if not targets:
        parser.error('至少要有一個目標標籤')

    book_tags, book_rows = load_corpus(csv_path)
    book_ids, strategy = find_books(book_tags, targets)

    if not book_ids:
        raise SystemExit(f'標籤 {targets} 無命中書')

    scans = read_scans(book_ids, scan_dir)
    if not scans:
        raise SystemExit(f'無 scan 資料，目錄：{scan_dir}')

    # 書名對照
    print(f'=== 配額分析：{targets} ===')
    print(f'策略：{strategy}，命中 {len(book_ids)} 書，'
          f'有 scan 資料 {len(scans)} 書')
    print()
    for bid in sorted(book_ids):
        row = book_rows.get(bid, {})
        name = row.get('書名', '???').strip()
        tags_hit = [t for t in targets if t in book_tags.get(bid, set())]
        print(f'  {bid}  {name}  ←  {tags_hit}')
    print()

    anchor = build_anchor(book_ids, scans, targets, strategy)

    # 控制台摘要
    print(f'章字數中位：{anchor["chapter"]["chars_median"]}')
    print(f'句均長中位：{anchor["sentence"]["sent_mean_median"]}')
    dlg = anchor["dialogue"]["dlg_pct_median"]
    print(f'對白%中位：{dlg*100:.1f}%' if dlg is not None else '對白%中位：N/A')
    print(f'露骨密度中位：{anchor["explicit"]["density_median"]}/千字')
    print(f'親熱章佔比中位：{anchor["explicit"]["hot_ch_pct_median"]*100:.1f}%')
    fhp = anchor['explicit']['first_hot_pos_pct_median']
    print(f'首個親熱章位置%：{fhp*100:.1f}%' if fhp is not None else '首個親熱章：N/A')
    print(f'章末鉤：{anchor["hook"]["distribution"]}')

    out_path = args.out
    anchor['meta']['source'] = {'csv': csv_path.name, 'scan_dir': scan_dir.name}
    output = json.dumps(anchor, ensure_ascii=False, indent=2, allow_nan=False)
    try:
        with open(out_path, 'x', encoding='utf-8') as f:
            f.write(output + '\n')
    except FileExistsError:
        parser.error(f'輸出檔已存在，不覆寫：{out_path}')
    print(f'\n→ anchors 已寫入：{out_path}')


if __name__ == '__main__':
    main()
