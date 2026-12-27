#!/usr/bin/env python3
"""`summarize_usage.py` の自己テスト。

使い方: python3 selftest_summarize_usage.py

標準ライブラリだけで動く。落ちたら非0で終わる。
記録の中身は作らず、架空のセッションだけを使う。
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import summarize_aggregate as sa  # noqa: E402
import summarize_correction as sc  # noqa: E402
import summarize_memory as sm  # noqa: E402
import summarize_estimates as se  # noqa: E402
import summarize_pricing as sp  # noqa: E402
import summarize_render as sr  # noqa: E402
import summarize_speaking as ss  # noqa: E402
import summarize_usage as su  # noqa: E402

failures: list[str] = []


def check(label: str, cond: bool, detail: str = "") -> None:
    if cond:
        print(f"  ok   {label}")
    else:
        print(f"  FAIL {label}{(': ' + detail) if detail else ''}")
        failures.append(label)


def session(sid: str, day: str, memory_name: str) -> tuple[list[dict], dict]:
    """3ターン（各5ステップ）と、そのセッションの内訳（メモリ1件）を返す。"""
    turns = [
        {"sessionId": sid, "at": f"{day}T10:0{n}:00+09:00", "steps": 5, "cacheRead": 0, "tools": []}
        for n in range(3)
    ]
    usage = {
        "memoryFiles": [{"name": memory_name, "source": "Project", "tokens": 1000}],
        "skills": [],
        "mcpTools": [],
    }
    return turns, usage


def build(sessions: list[tuple[str, str, str]]) -> list[dict]:
    """(セッションの ID, 開始日, メモリのパス) から、memory_estimates の入力を組む。"""
    by_session: dict[str, list[dict]] = {}
    contexts: dict[str, dict] = {}
    for sid, day, memory_name in sessions:
        turns, usage = session(sid, day, memory_name)
        by_session[sid] = turns
        contexts[sid] = usage
    steps = sum(t["steps"] for turns in by_session.values() for t in turns)
    coverage = {"stepsTotal": steps, "stepsMatched": steps}
    return sm.memory_estimates(by_session, contexts, coverage, 0.3)


def test_rename_before_and_after_are_separate_rows() -> None:
    print("改名の前後（CLAUDE.md と AGENTS.md）が別の行に出る")
    rows = build(
        [
            ("s1", "2026-10-20", "/work/CLAUDE.md"),
            ("s2", "2026-10-21", "/work/CLAUDE.md"),
            ("s3", "2026-10-25", "/work/AGENTS.md"),
        ]
    )
    targets = sorted(row["target"] for row in rows)
    check(
        "行の数が 3（CLAUDE.md の2日と AGENTS.md の1日）",
        len(rows) == 3,
        f"{len(rows)} 行: {targets}",
    )
    check(
        "CLAUDE.md の行が開始日ごとに分かれる",
        "CLAUDE.md（2026-10-20 開始）" in targets and "CLAUDE.md（2026-10-21 開始）" in targets,
        f"{targets}",
    )
    check(
        "改名後の AGENTS.md は改名前の CLAUDE.md と別の行",
        "AGENTS.md（2026-10-25 開始）" in targets,
        f"{targets}",
    )


def test_same_name_same_day_merges() -> None:
    print("同じ名前・同じ開始日は1行にまとまる")
    rows = build(
        [
            ("s1", "2026-10-22", "/work/CLAUDE.md"),
            ("s2", "2026-10-22", "/work/CLAUDE.md"),
        ]
    )
    check("1行に束ねられる", len(rows) == 1, f"{len(rows)} 行")
    check(
        "その行は2セッション分を数える",
        len(rows) == 1 and rows[0]["basis"]["sessions"] == 2,
        f"{rows[0]['basis'] if rows else None}",
    )


def test_each_row_counts_only_its_own_day() -> None:
    print("行の基礎は開始日が同じセッションだけを数える")
    rows = build(
        [
            ("s1", "2026-10-20", "/work/CLAUDE.md"),
            ("s2", "2026-10-21", "/work/CLAUDE.md"),
            ("s3", "2026-10-22", "/work/CLAUDE.md"),
        ]
    )
    by_target = {row["target"]: row for row in rows}
    check(
        "各行の sessions は 1",
        len(by_target) == 3 and all(row["basis"]["sessions"] == 1 for row in rows),
        f"{[(r['target'], r['basis']['sessions']) for r in rows]}",
    )


def row(sid: str, v: int, cache_read: int, inp: int = 10, out: int = 5, cache_creation: int = 20) -> dict:
    usage = {
        "model": "m1",
        "inputTokens": inp,
        "outputTokens": out,
        "cacheReadInputTokens": cache_read,
        "cacheCreationInputTokens": cache_creation,
    }
    return {"sessionId": sid, "v": v, "mode": "chat", "models": [usage]}


def replaced_of(window: list[dict], prior: list[dict] | None = None) -> tuple[list[dict], dict]:
    return sc.correct_records(window, prior or [], 0)


def test_recount_rows_are_replaced() -> None:
    print("再計上の疑いの行の補正")
    big = 2_000_000
    first = row("a", 3, big)
    second = row("a", 3, big, inp=8, out=6, cache_creation=25)
    # 2 行目は入力が 1 行目より小さいので疑われない。
    # 3 行目 = 1・2 行目の合計（入力 18・出力 11・作成 45）+ 今回ぶん
    third = row("a", 3, 2 * big + 700_000, inp=18 + 3, out=11 + 4, cache_creation=45 + 5)
    out, info = replaced_of([first, second, third])
    cache = out[2]["models"][0]["cacheReadInputTokens"]
    check("(a) v=3 の再計上の行が今回ぶんに置き換わり 1 行と数える", info["replacedRows"] == 1 and cache == 700_000 and out[2]["models"][0]["inputTokens"] == 3, f"{info} cache={cache}")
    check("(a) 引いたキャッシュ読みが出る", info["removedCacheReadTokens"] == 2 * big, f"{info}")
    out, info = replaced_of([row("b", 4, big), row("b", 4, big), row("b", 4, 3 * big + 1, 99, 99, 99)])
    check("(b) v=4 は置き換わらない", info["replacedRows"] == 0, f"{info}")
    out, info = replaced_of([row("c", 3, 100), row("c", 3, 500, 99, 99, 99)])
    check("(c) S のキャッシュ読みが 100 万未満なら置き換わらない", info["replacedRows"] == 0, f"{info}")
    out, info = replaced_of([row("d", 3, big), row("d", 3, big + 1, 5, 99, 99)])
    check("(d) 1 つの欄でも S を下回れば置き換わらない", info["replacedRows"] == 0, f"{info}")
    out, info = replaced_of([row("e", 3, big + 5, 99, 99, 99)], [row("e", 3, big)])
    check(
        "(e) 窓の前の日にしか前の行が無くても置き換わり、窓の外の行は出力に入らない",
        info["replacedRows"] == 1 and len(out) == 1 and out[0]["models"][0]["cacheReadInputTokens"] == 5,
        f"{info} {out}",
    )


def test_outside_breakdown_and_uncounted_tools() -> None:
    print("内訳の外と数えられないツール")
    models = [{"model": "m1", "inputTokens": 100, "cacheReadInputTokens": 900}]
    part = {"steps": 1, "tokens": {"inputTokens": 100, "cacheReadInputTokens": 400}, "tools": []}
    sub = {"steps": 1, "tokens": {"inputTokens": 0, "cacheReadInputTokens": 100}, "tools": []}
    rec = {"models": models, "breakdown": {"main": part, "subagent": sub}}
    data = sa.scopes([rec])
    outside = data["rows"].get("outside")
    check("内訳の外 = models − main − subagent（読み込み 1000 − 500 − 100 = 400）", bool(outside) and outside["readTokens"] == 400, f"{outside}")
    check("割合の分母は models の読み込み（main 50%）", data["rows"]["main"]["readShare"] == 50.0, f"{data['rows']['main']}")
    neg = sa.scopes([{"models": [{"model": "m1", "inputTokens": 1}], "breakdown": {"main": part, "subagent": sub}}])
    check("負は 0 にする", neg["rows"]["outside"]["readTokens"] == 0, f"{neg['rows']['outside']}")
    sessions = [
        {"usage": {"mcpTools": [{"name": n, "source": "tsukumo", "tokens": 10} for n in (
            "mcp__tsukumo__speak", "mcp__tsukumo__report", "mcp__tsukumo__work_plan", "mcp__tsukumo__phase_result", "mcp__tsukumo__other")]}}
    ]
    unused = sa.unused_mcp_tools([], sessions)
    names = [r["name"] for r in unused["rows"]]
    check("4 つのツールが未使用に出ない", names == ["mcp__tsukumo__other"], f"{names}")


FAKE_PRICES = {
    "fake-a": {"input": 1.0, "cacheRead": 0.1, "cacheWrite5m": 1.25, "cacheWrite1h": 2.0, "output": 5.0},
}


def fake_usage(model: str, cost: float, inp: int = 1_000_000, read: int = 1_000_000, create: int = 1_000_000, out: int = 1_000_000) -> dict:
    return {
        "model": model,
        "inputTokens": inp,
        "cacheReadInputTokens": read,
        "cacheCreationInputTokens": create,
        "outputTokens": out,
        "costUsd": cost,
    }


def with_fake_prices(fn):
    saved = sp.PRICE_TABLE
    sp.PRICE_TABLE = FAKE_PRICES
    try:
        return fn()
    finally:
        sp.PRICE_TABLE = saved


def test_unknown_model_is_excluded_and_counted() -> None:
    print("表に無いモデルは換算から外れ、行数と消費量が出る")

    def run() -> None:
        records = [
            {"models": [fake_usage("fake-a-1", 8.35), fake_usage("other-x", 1.0, 10, 20, 30, 40)]},
            {"models": [fake_usage("other-x", 1.0, 1, 2, 3, 4)]},
        ]
        result = sp.analyze(records)
        un = result["pricing"]["unconvertible"]
        check("換算できるのは fake-a-1 だけ", list(result["priced"]) == ["fake-a-1"], f"{list(result['priced'])}")
        check("換算できないモデルの行数 2・消費量 110", un["rows"] == 2 and un["consumedTokens"] == 110, f"{un}")
        check("名前が出る", un["models"] == ["other-x"], f"{un}")
        check("出どころと取得日がある", bool(result["pricing"]["source"]) and result["pricing"]["retrievedAt"] == "2026-11-28")

    with_fake_prices(run)


def test_cross_check_warns_outside_band() -> None:
    print("検算: costUsd が幅の外なら警告")

    def run() -> None:
        # 各 100 万トークン: 基礎 = 1 + 0.1 + 5 = 6.1。下 = 6.1 + 1.25 = 7.35、上 = 6.1 + 2 = 8.1
        low, high = 7.35, 8.1
        for cost, expected in (
            (7.35, False),
            (8.1, False),
            (0.9 * low + 0.01, False),
            (0.9 * low - 0.01, True),
            (1.1 * high - 0.01, False),
            (1.1 * high + 0.01, True),
        ):
            row = sp.split_models([{"models": [fake_usage("fake-a", cost)]}])[0]["fake-a"]
            got = sp.cross_check("fake-a", row)
            check(f"cost={cost:.3f} の警告は {expected}", got is not None and got["warning"] is expected, f"{got}")
        result = sp.analyze([{"models": [fake_usage("fake-a", 20.0)]}])
        check("警告の出たモデルは usable から外れる", result["usable"] == {} and result["pricing"]["warnings"] == ["fake-a"], f"{result['pricing']}")

    with_fake_prices(run)


def test_cache_creation_share_is_remainder() -> None:
    print("キャッシュ作成の割合は costUsd から残りで出る")

    def run() -> None:
        # 各 100 万トークン、costUsd 8.0: 入力 1.0・読み 0.1・出力 5.0 → 作成は残りの 1.9
        rows = sp.split_models([{"models": [fake_usage("fake-a", 8.0)]}])[0]
        shares = sp.weighted_type_shares(rows)
        expected = {"inputTokens": 12.5, "cacheReadInputTokens": 1.25, "cacheCreationInputTokens": 23.75, "outputTokens": 62.5}
        check("4 種類の割合が手計算と合う", shares == expected, f"{shares}")
        check("分母は costUsd の合計", abs(sp.weighted_denominator(rows) - 8.0) < 1e-9)
        avg = sp.average_cache_read_price(rows)
        check("キャッシュ読みの平均単価（1 トークンあたり 0.1 / 100 万）", avg is not None and abs(avg - 0.1e-6) < 1e-15, f"{avg}")

    with_fake_prices(run)


def collect_keys(value: object) -> list[str]:
    if isinstance(value, dict):
        return [str(k) for k in value] + [k for v in value.values() for k in collect_keys(v)]
    if isinstance(value, list):
        return [k for v in value for k in collect_keys(v)]
    return []


BANNED_KEY_WORDS = ("cost", "usd", "dollar")


def banned_keys(value: object) -> list[str]:
    return [k for k in collect_keys(value) if any(w in k.lower() for w in BANNED_KEY_WORDS)]


def test_no_dollar_amount_in_new_output_keys() -> None:
    print("新しい出力の鍵にドルの額を示す語が無い")

    def run() -> None:
        records = [{"models": [fake_usage("fake-a", 8.0), fake_usage("other-x", 1.0)]}]
        result = sp.analyze(records)
        out = {
            "pricing": result["pricing"],
            "typeSharePctByPrice": sp.weighted_type_shares(result["usable"]),
        }
        check("鍵に cost・usd・dollar を含む語が無い", banned_keys(out) == [], f"{banned_keys(out)}")
        check("検査は 1 つ入れた入力で落ちる", banned_keys({"a": [{"totalCostUsd": 1}]}) == ["totalCostUsd"])

    with_fake_prices(run)


def totals_records() -> list[dict]:
    return [{"mode": "chat", "models": [fake_usage("fake-a", 8.0), fake_usage("other-x", 1.0)]}]


def test_totals_two_columns() -> None:
    print("種類の内訳・モデル別が重みなしと API 単価換算の 2 列で出る")

    def run() -> None:
        data = sa.totals(totals_records())
        overall = data["overall"]
        check("重みなしの種類の内訳は 4 種類が 25% ずつ", set(overall["typeSharePct"].values()) == {25.0}, f"{overall['typeSharePct']}")
        expected = {"inputTokens": 12.5, "cacheReadInputTokens": 1.25, "cacheCreationInputTokens": 23.75, "outputTokens": 62.5}
        check("API 単価換算の種類の内訳は換算できるモデルだけで手計算と合う", overall["typeSharePctByPrice"] == expected, f"{overall['typeSharePctByPrice']}")
        a = data["by_model"]["fake-a"]
        check("モデル別（fake-a）の 2 列は 50.0 と 100.0", (a["consumedSharePct"], a["priceSharePct"]) == (50.0, 100.0), f"{a}")
        check("換算できないモデルの API 単価換算は None", data["by_model"]["other-x"]["priceSharePct"] is None)
        check("pricing に換算できないモデルが出る", data["pricing"]["unconvertible"]["rows"] == 1, f"{data['pricing']}")

    with_fake_prices(run)


def estimate_records() -> list[dict]:
    turns = []
    for n in range(3):
        main = {
            "steps": 2,
            "tokens": {"cacheReadInputTokens": 1_000_000},
            "tools": [{"name": "Read", "calls": 1, "resultBytes": 400_000}],
        }
        turns.append(
            {
                "sessionId": "s1",
                "at": f"2026-11-27T10:0{n}:00+09:00",
                "mode": "chat",
                "models": [fake_usage("fake-a", 8.0)],
                "breakdown": {"main": main},
            }
        )
    return turns


def test_estimate_item_has_both_shares() -> None:
    print("見積もりの件が 2 本の割合を持ち、効きめは API 単価換算の割合で決まる")

    def run() -> None:
        records = estimate_records()
        assumptions = {"resultTrim": 0.5, "memoryTrim": 0.3, "sessionThreshold": 200_000}
        est = se.estimates(records, [], {"rows": []}, assumptions, 10)
        item = next((i for i in est["items"] if i["kind"] == "tool-result"), None)
        check("tool-result の件が出る", item is not None, f"{est['status']} {est['reasons']}")
        if item is None:
            return
        tokens = item["estimatedTokens"]
        check("sharePct は重みなしの分母（12,000,000）で割る", item["sharePct"] == round(100 * tokens / 12_000_000, 2), f"{item['sharePct']}")
        check(
            "sharePctByPrice は平均単価 × トークン ÷ 換算の合計",
            item["sharePctByPrice"] == round(100 * tokens * 0.1e-6 / 24.0, 2),
            f"{item['sharePctByPrice']}",
        )
        check("impact は sharePctByPrice から決まる", item["impact"] == se.impact_of(item["sharePctByPrice"]))
        check(
            "この件は 2 本の物差しで効きめが分かれる（重みなしで決めると別の効きめになる）",
            se.impact_of(item["sharePct"]) != se.impact_of(item["sharePctByPrice"]),
            f"{item['sharePct']} {item['sharePctByPrice']}",
        )
        check("assumptions に換算の仮定が載る", se.PRICE_BASIS in item["assumptions"].values(), f"{item['assumptions']}")
        check("版が 4", est["version"] == 4)
        check("大口を渡さなければ excludedBursts は None", est["denominator"]["excludedBursts"] is None)

    with_fake_prices(run)


def test_estimate_denominator_excludes_bursts() -> None:
    print("単発の大口は 2 本の割合の分母から引かれる")

    def run() -> None:
        records = estimate_records()
        assumptions = {"resultTrim": 0.5, "memoryTrim": 0.3, "sessionThreshold": 200_000}
        bursts = {"tokens": 2_000_000, "weighted": 4.0}
        est = se.estimates(records, [], {"rows": []}, assumptions, 10, bursts)
        item = next((i for i in est["items"] if i["kind"] == "tool-result"), None)
        check("tool-result の件が出る", item is not None, f"{est['status']} {est['reasons']}")
        if item is None:
            return
        tokens = item["estimatedTokens"]
        check("分母の値は大口のトークンを引いた 10,000,000", est["denominator"]["value"] == 10_000_000, f"{est['denominator']}")
        check("sharePct は大口を引いた分母で割る", item["sharePct"] == round(100 * tokens / 10_000_000, 2), f"{item['sharePct']}")
        check(
            "sharePctByPrice は大口の換算を引いた合計で割る",
            item["sharePctByPrice"] == round(100 * tokens * 0.1e-6 / 20.0, 2),
            f"{item['sharePctByPrice']}",
        )
        check("引いた量が excludedBursts に出る", est["denominator"]["excludedBursts"] == bursts, f"{est['denominator']}")
        check(
            "大口を引いたときは transcript の断り書きが出ない",
            not any("transcript" in c for c in est["caveats"]),
            f"{est['caveats']}",
        )

    with_fake_prices(run)


def test_render_two_columns() -> None:
    print("render の出力に 2 列の見出しが出る")

    def run() -> None:
        records = estimate_records()
        turns = {"records": records, "found_days": ["2026-11-27"], "missing_days": [], "broken_lines": 0}
        sessions = {"sessions": [], "found_days": [], "missing_days": [], "lines": 0, "broken_lines": 0}
        assumptions = {"resultTrim": 0.5, "memoryTrim": 0.3, "sessionThreshold": 200_000}
        report = su.build_report(Path("/nonexistent"), ["2026-11-27", "2026-11-28"], turns, sessions, 5, assumptions)
        text = sr.render(report, 5)
        check("種類の内訳の見出しに 重みなし と API 単価換算", any("種類の内訳" in l and "重みなし" in l and "API 単価換算" in l for l in text.splitlines()), text[:400])
        check("見積もりの表の見出しにも 2 列", any("≈減るトークン" in l and "重みなし" in l and "API 単価換算" in l for l in text.splitlines()))
        check(
            "効きめの注記は API 単価換算の割合で決め、換算できない件だけ重みなしと書く",
            "効きめ（API 単価換算の割合で決め、換算できない件だけ重みなしの割合で決める）" in text,
            next((l for l in text.splitlines() if "効きめ（" in l), "注記が無い"),
        )

    with_fake_prices(run)


def test_speaking_by_day() -> None:
    print("speakOnlySteps と progressNudge の日ごとの数")
    records = [
        {"at": "2026-11-27T10:00:00+09:00", "speakOnlySteps": 2, "progressNudge": "spoke"},
        {"at": "2026-11-27T11:00:00+09:00", "speakOnlySteps": 3, "progressNudge": "silent"},
        {"at": "2026-11-28T09:00:00+09:00"},
    ]
    rows = {r["day"]: r for r in ss.speaking_by_day(records)}
    first = rows["2026-11-27"]
    check("日ごとに分かれ、speakOnlySteps が合計される", (first["turns"], first["speakOnlySteps"]) == (2, 5), str(first))
    check("spoke と silent を数える", (first["spoke"], first["silent"]) == (1, 1), str(first))
    check("欄の無い古い行は 0", rows["2026-11-28"] == {"day": "2026-11-28", "turns": 1, "speakOnlySteps": 0, "spoke": 0, "silent": 0}, str(rows))

    def run() -> None:
        turns = {"records": records, "found_days": ["2026-11-27"], "missing_days": [], "broken_lines": 0}
        sessions = {"sessions": [], "found_days": [], "missing_days": [], "lines": 0, "broken_lines": 0}
        assumptions = {"resultTrim": 0.5, "memoryTrim": 0.3, "sessionThreshold": 200_000}
        report = su.build_report(Path("/nonexistent"), ["2026-11-27", "2026-11-28"], turns, sessions, 5, assumptions)
        text = sr.render(report, 5)
        check("render の節に日ごとの行が出る", any("2026-11-27" in l and "spoke" not in l and l.split()[2] == "5" for l in text.splitlines()), text[-600:])

    with_fake_prices(run)


if __name__ == "__main__":
    print("summarize_usage.py の自己テスト")
    test_speaking_by_day()
    test_totals_two_columns()
    test_estimate_item_has_both_shares()
    test_estimate_denominator_excludes_bursts()
    test_render_two_columns()
    test_unknown_model_is_excluded_and_counted()
    test_cross_check_warns_outside_band()
    test_cache_creation_share_is_remainder()
    test_no_dollar_amount_in_new_output_keys()
    test_recount_rows_are_replaced()
    test_outside_breakdown_and_uncounted_tools()
    test_rename_before_and_after_are_separate_rows()
    test_same_name_same_day_merges()
    test_each_row_counts_only_its_own_day()
    if failures:
        print(f"\n{len(failures)} 件失敗")
        sys.exit(1)
    print("\nすべて通った")
