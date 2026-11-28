#!/usr/bin/env python3
"""`summarize_usage.py` の自己テスト。

使い方: python3 selftest_summarize_usage.py

標準ライブラリだけで動く。落ちたら非0で終わる。
記録の中身は作らず、架空のセッションだけを使う。
"""

from __future__ import annotations

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import summarize_aggregate as sa  # noqa: E402
import summarize_correction as sc  # noqa: E402
import summarize_memory as sm  # noqa: E402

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


if __name__ == "__main__":
    print("summarize_usage.py の自己テスト")
    test_recount_rows_are_replaced()
    test_outside_breakdown_and_uncounted_tools()
    test_rename_before_and_after_are_separate_rows()
    test_same_name_same_day_merges()
    test_each_row_counts_only_its_own_day()
    if failures:
        print(f"\n{len(failures)} 件失敗")
        sys.exit(1)
    print("\nすべて通った")
