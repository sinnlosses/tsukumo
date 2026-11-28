#!/usr/bin/env python3
"""持ち場（main・Agent ツール・Workflow）ごとの消費、エージェントの種類ごとの表、ステップの構成、main の文脈長を出す。

期間の token-usage/ の記録に出る sessionId の transcript（と subagents/）だけを読む。
読むのは数と名前だけで、文面は出さない。どこにも書かず、どこへも送らない。出力にドルの額は入れない。

使い方:
    python3 summarize_scopes.py --days 7
    python3 summarize_scopes.py --since 2026-11-21 --until 2026-11-27 --json
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from datetime import date

from summarize_pricing import PER_MTOK, price_of
from summarize_records import read_turn_records, resolve_days, resolve_home
from summarize_subagent_steps import EXPLORE_COMMANDS, EXPLORE_TOOLS, resolve_projects_dir
from summarize_transcripts import AGENT, MAIN, WORKFLOW, Step, find_session_transcripts, local_day, percentile, read_transcript

SCOPES = (MAIN, AGENT, WORKFLOW)
THRESHOLDS = (200_000, 250_000, 300_000)


def main() -> int:
    args = parse_args()
    days = resolve_days(args)
    session_ids = {str(r["sessionId"]) for r in read_turn_records(resolve_home(args.home), days)["records"] if r.get("sessionId")}
    since, until = date.fromisoformat(days[0]), date.fromisoformat(days[-1])
    runs: list[list[Step]] = []
    compactions: list[tuple[str, int]] = []
    for path, scope in find_session_transcripts(resolve_projects_dir(args.projects_dir), args.project, session_ids):
        transcript = read_transcript(path, scope)
        steps = [s for s in transcript.steps if in_period(s.time, since, until)]
        if steps:
            runs.append(steps)
        if scope == MAIN:
            compactions += [(c[0], c[1]) for c in transcript.compactions if in_period(c[3], since, until)]
    report = build_report(since, until, len(session_ids), runs, compactions)
    print(json.dumps(report, ensure_ascii=False, indent=2) if args.json else render(report))
    return 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="持ち場ごとの消費とステップの構成を数える")
    parser.add_argument("--days", type=int, default=7, help="直近の日数（既定 7）")
    parser.add_argument("--since", help="開始日 YYYY-MM-DD（--days より優先）")
    parser.add_argument("--until", help="終了日 YYYY-MM-DD（既定は今日）")
    parser.add_argument("--home", help="記録の置き場（既定 ~/.tsukumo）")
    parser.add_argument("--projects-dir", help="transcript の置き場（既定 ~/.claude/projects）")
    parser.add_argument("--project", default="tsukumo", help="記録が無いときだけ使う、プロジェクトのディレクトリ名の語")
    parser.add_argument("--json", action="store_true", help="集計を JSON で出す")
    return parser.parse_args()


def in_period(time: str, since: date, until: date) -> bool:
    day = local_day(time)
    return day is not None and since <= day <= until


def weight(step: Step) -> float | None:
    price = price_of(step.model)
    if price is None:
        return None
    return (
        step.input * price["input"]
        + step.cache_read * price["cacheRead"]
        + step.cache_5m * price["cacheWrite5m"]
        + step.cache_1h * price["cacheWrite1h"]
        + step.output * price["output"]
    ) / PER_MTOK


def tokens(step: Step) -> int:
    return step.context + step.output


def pct(part: float, whole: float) -> float:
    return round(100 * part / whole, 1) if whole else 0.0


def is_read_step(step: Step) -> bool:
    if len(step.tools) != 1:
        return False
    name, word = step.tools[0]
    return name == "Read" or name in EXPLORE_TOOLS or (name == "Bash" and word in EXPLORE_COMMANDS)


def read_run_excess(run: list[Step]) -> int:
    """読み取りのステップの連続区間の、2 ステップ目以降の数（区間の長さ − 1 の合計）。"""
    excess = 0
    length = 0
    for step in run:
        if is_read_step(step):
            length += 1
            continue
        excess += max(length - 1, 0)
        length = 0
    return excess + max(length - 1, 0)


def scope_rows(runs: list[list[Step]]) -> dict[str, dict]:
    steps_of = {scope: [s for run in runs if run[0].scope == scope for s in run] for scope in SCOPES}
    total_tokens = sum(tokens(s) for steps in steps_of.values() for s in steps)
    weights = {scope: [w for s in steps if (w := weight(s)) is not None] for scope, steps in steps_of.items()}
    total_weight = sum(sum(ws) for ws in weights.values())
    return {
        scope: {
            "steps": len(steps),
            "input": sum(s.input for s in steps),
            "cacheRead": sum(s.cache_read for s in steps),
            "cache5m": sum(s.cache_5m for s in steps),
            "cache1h": sum(s.cache_1h for s in steps),
            "output": sum(s.output for s in steps),
            "unweightedPct": pct(sum(tokens(s) for s in steps), total_tokens),
            "weightedPct": pct(sum(weights[scope]), total_weight),
            "unpricedSteps": len(steps) - len(weights[scope]),
        }
        for scope, steps in steps_of.items()
    }


def agent_type_rows(runs: list[list[Step]]) -> list[dict]:
    groups: dict[tuple[str, str], list[list[Step]]] = defaultdict(list)
    for run in runs:
        if run[0].scope != MAIN:
            groups[(run[0].scope, run[0].agent_type or "(不明)")].append(run)
    rows = [
        {
            "scope": scope,
            "agentType": agent_type,
            "agents": len(group),
            "steps": sum(len(r) for r in group),
            "cacheRead": sum(s.cache_read for r in group for s in r),
            "inputTotal": sum(s.context for r in group for s in r),
            "firstContextMean": round(sum(r[0].context for r in group) / len(group)),
            "stepsMedian": percentile([len(r) for r in group], 0.5),
        }
        for (scope, agent_type), group in groups.items()
    ]
    return sorted(rows, key=lambda row: -row["cacheRead"])


def composition(runs: list[list[Step]]) -> dict[str, dict]:
    out = {}
    for scope in SCOPES:
        scoped = [r for r in runs if r[0].scope == scope]
        steps = [s for r in scoped for s in r]
        excess = sum(read_run_excess(r) for r in scoped)
        out[scope] = {
            "steps": len(steps),
            "singleToolSteps": sum(1 for s in steps if len(s.tools) == 1),
            "singleToolPct": pct(sum(1 for s in steps if len(s.tools) == 1), len(steps)),
            "readRunExcess": excess,
            "readRunExcessPct": pct(excess, len(steps)),
        }
    return out


def excess_over(step: Step, threshold: int) -> int:
    return min(step.cache_read, step.context - threshold) if step.context >= threshold else 0


def main_context(runs: list[list[Step]], compactions: list[tuple[str, int]]) -> dict | None:
    steps = [s for r in runs if r[0].scope == MAIN for s in r]
    if not steps:
        return None
    contexts = [s.context for s in steps]
    total_read = sum(s.cache_read for r in runs for s in r)
    pre = [p for _, p in compactions]
    triggers: dict[str, int] = defaultdict(int)
    for trigger, _ in compactions:
        triggers[trigger] += 1
    return {
        "steps": len(steps),
        "median": percentile(contexts, 0.5),
        "p75": percentile(contexts, 0.75),
        "p90": percentile(contexts, 0.9),
        "max": max(contexts),
        "thresholds": [
            {
                "threshold": t,
                "stepsPct": pct(sum(1 for c in contexts if c >= t), len(contexts)),
                "excessCacheRead": sum(excess_over(s, t) for s in steps),
                "excessOfAllReadPct": pct(sum(excess_over(s, t) for s in steps), total_read),
            }
            for t in THRESHOLDS
        ],
        "compactions": dict(triggers),
        "preTokens": {"median": percentile(pre, 0.5), "min": min(pre), "max": max(pre)} if pre else None,
    }


def build_report(since: date, until: date, sessions: int, runs: list[list[Step]], compactions: list[tuple[str, int]]) -> dict:
    return {
        "period": {"since": since.isoformat(), "until": until.isoformat()},
        "sessions": sessions,
        "transcripts": len(runs),
        "scopes": scope_rows(runs),
        "agentTypes": agent_type_rows(runs),
        "composition": composition(runs),
        "mainContext": main_context(runs, compactions),
    }


def render(report: dict) -> str:
    period = report["period"]
    lines = [
        f"持ち場ごとの消費（{period['since']} 〜 {period['until']}、記録のセッション {report['sessions']} 件、transcript {report['transcripts']} 本）",
        "",
        "1. 持ち場",
        "| 持ち場 | ステップ | 読み込み | キャッシュ読み | 作成5分 | 作成1時間 | 出力 | 重みなし% | 単価換算% | 換算外 |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    lines += [
        f"| {s} | {r['steps']:,} | {r['input']:,} | {r['cacheRead']:,} | {r['cache5m']:,} | {r['cache1h']:,} | "
        f"{r['output']:,} | {r['unweightedPct']} | {r['weightedPct']} | {r['unpricedSteps']:,} |"
        for s, r in report["scopes"].items()
    ]
    lines += [
        "",
        "2. エージェントの種類",
        "| 持ち場 | 種類 | 本数 | ステップ | 読み込み | 最初の文脈の平均 | 1本のステップ中央 |",
        "| --- | --- | ---: | ---: | ---: | ---: | ---: |",
    ]
    lines += [
        f"| {r['scope']} | {r['agentType']} | {r['agents']:,} | {r['steps']:,} | {r['inputTotal']:,} | "
        f"{r['firstContextMean']:,} | {r['stepsMedian']} |"
        for r in report["agentTypes"]
    ]
    lines += [
        "",
        "3. ステップの構成",
        "| 持ち場 | ツール1件のみ% | 読み取り区間の2歩目以降 | 割合% |",
        "| --- | ---: | ---: | ---: |",
    ]
    lines += [
        f"| {s} | {r['singleToolPct']} | {r['readRunExcess']:,} | {r['readRunExcessPct']} |"
        for s, r in report["composition"].items()
    ]
    context = report["mainContext"]
    if context is not None:
        lines += [
            "",
            "4. main の文脈長",
            f"中央 {context['median']:,}、75% 点 {context['p75']:,}、90% 点 {context['p90']:,}、最大 {context['max']:,}",
            "| しきい値 | ステップ% | 超過分のキャッシュ読み | 全持ち場の読みに占める% |",
            "| ---: | ---: | ---: | ---: |",
        ]
        lines += [
            f"| {t['threshold']:,} | {t['stepsPct']} | {t['excessCacheRead']:,} | {t['excessOfAllReadPct']} |"
            for t in context["thresholds"]
        ]
        pre = context["preTokens"]
        lines.append(
            f"圧縮 {context['compactions']}"
            + (f"、圧縮前の中央 {pre['median']:,}・最小 {pre['min']:,}・最大 {pre['max']:,}" if pre else "")
        )
    return "\n".join(lines)


if __name__ == "__main__":
    raise SystemExit(main())
