"""選題分析：榜單 CSV → 主題流量＋付費信號 → 選題卡骨架。

對齊 templates/market_pilot_prompt.md：
- 主題流量與付費分開看，人氣（榜位／書數）是代理指標，不是收入。
- 題材可多標籤，保留重疊；輸出「主題×作品」矩陣，不把重疊書數相加冒充市場占比。
- 付費牆位置是「可比較的付費信號」，不是銷售額。

用法：
    python3 tools/selection_analysis.py <csv> [--top N] [--theme 主題]
    --theme：對單一主題輸出選題卡骨架（含該主題的書名例證與反例）
"""

import argparse
import csv
import re
from collections import defaultdict
from statistics import median


def parse_tags(s):
    return [t.strip() for t in re.split(r"[｜|]", s or "") if t.strip()]


def parse_paywall(s):
    s = (s or "").strip()
    if not s or "全書免費" in s or "0 章回" in s:
        return None
    if "首章即付費" in s:
        return 1
    m = re.search(r"(\d+)", s)
    return int(m.group(1)) if m else None


def to_int(s):
    try:
        return int(s)
    except (TypeError, ValueError):
        return None


def load(csv_path):
    rows = []
    with open(csv_path, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if not {"名次", "標籤"} <= set(reader.fieldnames or []):
            raise SystemExit("CSV 缺少「名次」或「標籤」欄位")
        for line, r in enumerate(reader, start=2):
            if (to_int(r.get("名次")) or 0) < 1:
                raise SystemExit(f"CSV 第 {line} 列的名次不是正整數")
            rows.append(r)
    return rows


def theme_stats(rows):
    stats = defaultdict(lambda: {"books": [], "paywalls": [], "free_ch": [],
                                 "total_ch": []})
    for r in rows:
        rank = to_int(r.get("名次")) or 0
        tags = parse_tags(r.get("標籤"))
        pw = parse_paywall(r.get("付費牆位置"))
        free = to_int(r.get("免費章數"))
        total = to_int(r.get("總章數"))
        for t in tags:
            s = stats[t]
            s["books"].append(rank)
            if pw is not None:
                s["paywalls"].append(pw)
            if free is not None:
                s["free_ch"].append(free)
            if total is not None:
                s["total_ch"].append(total)
    return stats


def fmt(v):
    return f"{v:.1f}" if isinstance(v, float) else str(v)


def main():
    parser = argparse.ArgumentParser(description="比較榜位與已記錄的付費牆訊號")
    parser.add_argument("csv")
    parser.add_argument("--top", type=int, default=2, help="各榜最多列出幾個主題")
    parser.add_argument("--theme", help="輸出個別主題選題卡")
    args = parser.parse_args()
    if args.top < 1:
        parser.error("--top 必須是正整數")
    csv_path, theme = args.csv, args.theme

    rows = load(csv_path)
    stats = theme_stats(rows)

    if theme:
        return show_theme_card(theme, stats, rows)

    # 需書數≥2 才進「流量／付費 top」排名，避免單本偏頗
    flow = []
    pay = []
    for t, s in stats.items():
        n = len(s["books"])
        avg = sum(s["books"]) / n if n else 0
        pr = len(s["paywalls"]) / n if n else 0
        if n >= 2:
            flow.append((t, n, avg, pr))
        if s["paywalls"] and n >= 2:
            pay.append((t, n, avg, pr))

    flow.sort(key=lambda x: x[2])            # 平均名次升序（越小越靠前）
    pay.sort(key=lambda x: -x[3])            # 付費牆率降序

    k_flow = min(len(flow), args.top)
    k_pay = min(len(pay), args.top)

    print(f"=== 選題分析：{csv_path}（總書數 {len(rows)}）===\n")
    print(f"【流量前 {k_flow}】（平均名次最靠前，書數≥2 才計）")
    print(f"{'主題':<14}{'書數':>5}{'平均名次':>9}{'付費牆率':>9}")
    print("-" * 42)
    flow_top = flow[:k_flow]
    for t, n, avg, pr in flow_top:
        print(f"{t:<14}{n:>5}{avg:>9.1f}{pr:>8.0%}")

    print(f"\n【付費前 {k_pay}】（付費牆率最高）")
    print(f"{'主題':<14}{'書數':>5}{'平均名次':>9}{'付費牆率':>9}")
    print("-" * 42)
    pay_top = pay[:k_pay]
    for t, n, avg, pr in pay_top:
        print(f"{t:<14}{n:>5}{avg:>9.1f}{pr:>8.0%}")

    # 結合：流量 top 與付費 top 的交集＋建議組合
    ft = {t for t, *_ in flow_top}
    pt = {t for t, *_ in pay_top}
    inter = sorted(ft & pt)
    print("\n【結合建議】")
    if inter:
        print(f"  流量∩付費 都靠前的主題：{', '.join(inter)}")
        print(f"  建議方向：優先寫「{', '.join(inter)}」——既在流量榜靠前，付費牆率也高。")
    elif ft and pt:
        print(f"  流量前 {k_flow}：{', '.join(ft)}")
        print(f"  付費前 {k_pay}：{', '.join(pt)}")
        print(f"  無交集主題，建議組合：「{' + '.join(ft)}」搭「{' + '.join(pt)}」的題材方向。")
    else:
        print("  至少一個榜單證據不足，不提出組合結論。")

    print("\n說明：平均名次＝流量代理（人氣），付費牆率＝付費信號；兩者分開讀，")
    print("重疊標籤不相加成市場占比；單次 Top30 快照是代理指標，不是流量增量。")
    print("付費牆率的分母包含未記錄項目，只是樣本中可確認有付費牆的比例。")


def show_theme_card(theme, stats, rows):
    s = stats.get(theme)
    if not s:
        raise SystemExit(f"未找到主題：{theme}")
    n = len(s["books"])
    avg = sum(s["books"]) / n
    pr = len(s["paywalls"]) / n
    avg_pw = median(s["paywalls"]) if s["paywalls"] else None
    free_med = median(s["free_ch"]) if s["free_ch"] else None
    total_med = median(s["total_ch"]) if s["total_ch"] else None

    # 該主題的書（書名 + 名次 + 付費牆）
    members = []
    for r in rows:
        if theme in parse_tags(r.get("標籤")):
            members.append((to_int(r.get("名次")) or 0,
                            r.get("書名", "").strip(),
                            parse_paywall(r.get("付費牆位置")),
                            to_int(r.get("總章數"))))
    members.sort(key=lambda x: x[0])

    print(f"=== 選題卡骨架：主題「{theme}」===\n")
    print(f"書數 {n}，平均名次 {avg:.1f}，付費牆率 {pr:.0%}，"
          f"付費牆中位 {avg_pw if avg_pw else '—'}，"
          f"免費章中位 {free_med if free_med else '—'}，"
          f"總章中位 {total_med if total_med else '—'}")
    print("\n作品例證（名次／書名／付費牆位置／總章）：")
    for rank, name, pw, total in members:
        pw_s = f"第{pw}章" if pw else "未記錄牆位或全書免費"
        print(f"  {rank:>2}  {name[:30]:<32} {pw_s:<8} {total}章")

    print("\n選題卡待填欄位（依 market_pilot_prompt.md）：")
    for field in ["目標讀者", "核心關係與衝突", "主要情緒回報", "書名與簡介承諾",
                  "市場證據（來源＋日期）", "反例與不確定性", "首篇（十五章）可交付的回報"]:
        print(f"  - {field}：___")


if __name__ == "__main__":
    main()
