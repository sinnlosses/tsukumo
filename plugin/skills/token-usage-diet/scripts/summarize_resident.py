#!/usr/bin/env python3
"""常駐文書（起動時の指示ファイル・スキル一覧・後から読み込まれた規則）の本数と大きさ、ワークフローの単発の大口を出す。

読むのは attachment の種類・ファイルの basename・content のバイト数と、assistant の usage だけ。中身は長さだけ測って捨てる。
単発の大口は、ワークフローの 1 回の実行（subagents/workflows/wf_* のディレクトリ 1 つ）の API 単価換算が、
期間の消費（全持ち場）の BURST_THRESHOLD_PCT % 以上のもの。恒常的な消費と混ぜないために別に出す。
どこにも書かず、どこへも送らない。

使い方:
    python3 summarize_resident.py --days 7
    python3 summarize_resident.py --since 2026-11-21 --until 2026-11-27 --json
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from datetime import date

from summarize_events import add_period_arguments
from summarize_records import read_turn_records, resolve_days, resolve_home
from summarize_scopes import in_period, pct, weight
from summarize_subagent_steps import resolve_projects_dir
from summarize_transcripts import MAIN, WORKFLOW, Step, find_session_transcripts, read_agent_type, read_transcript

BURST_THRESHOLD_PCT = 10.0
NO_PLUGIN = "(プラグイン無し)"


def build_resident(items: list[tuple[str, str, str, str, int]]) -> list[dict]:
    """items は (持ち場, エージェントの種類, 種類, basename, バイト数)。"""
    groups: dict[tuple[str, str, str, str], list[int]] = defaultdict(list)
    for scope, agent_type, kind, name, size in items:
        groups[(scope, agent_type or "(main)", kind, name)].append(size)
    rows = [
        {"scope": s, "agentType": a, "kind": k, "name": n, "loads": len(sizes), "meanBytes": round(sum(sizes) / len(sizes))}
        for (s, a, k, n), sizes in groups.items()
    ]
    return sorted(rows, key=lambda r: -r["loads"] * r["meanBytes"])


def plugin_of(agent_type: str) -> str:
    return agent_type.split(":", 1)[0] if ":" in agent_type else NO_PLUGIN


def build_bursts(
    workflow_runs: dict[str, list[Step]],
    agent_counts: dict[str, int],
    total_weight: float,
    threshold_pct: float = BURST_THRESHOLD_PCT,
) -> dict:
    """agent_counts は実行ごとの、期間にステップがある記録の本数。"""
    rows = []
    for run_id, steps in workflow_runs.items():
        weights = [w for s in steps if (w := weight(s)) is not None]
        rows.append(
            {
                "run": run_id,
                "plugins": sorted({plugin_of(s.agent_type) for s in steps}),
                "agents": agent_counts[run_id],
                "steps": len(steps),
                "input": sum(s.input for s in steps),
                "cacheRead": sum(s.cache_read for s in steps),
                "cacheCreate": sum(s.cache_5m + s.cache_1h for s in steps),
                "output": sum(s.output for s in steps),
                "weightedPct": pct(sum(weights), total_weight),
                "weighted": sum(weights),
            }
        )
    burst = [r for r in rows if total_weight and 100 * r["weighted"] / total_weight >= threshold_pct]
    steady = [r for r in rows if r not in burst]
    return {
        "thresholdPct": threshold_pct,
        "totalWeighted": total_weight,
        "bursts": sorted(burst, key=lambda r: -r["weighted"]),
        "byName": bursts_by_name(burst, total_weight),
        "steadyWorkflowPct": pct(sum(r["weighted"] for r in steady), total_weight),
        "steadyWorkflowRuns": len(steady),
        "otherScopesPct": pct(total_weight - sum(r["weighted"] for r in rows), total_weight),
    }


def bursts_by_name(burst: list[dict], total_weight: float) -> list[dict]:
    """大口の実行をプラグインの名前（実行に出たプラグインを「, 」でつないだもの）ごとに束ねる。

    tokens は 4 種（読み込み・キャッシュ読み・作成・出力）を重みなしで足した数で、
    summarize_estimates.py の分母（CONSUMED_TOKEN_KEYS）と同じ数え方。weighted は分母の API 単価換算から引く量。
    """
    groups: dict[str, list[dict]] = defaultdict(list)
    for row in burst:
        groups[", ".join(row["plugins"])].append(row)
    named = [
        {
            "name": name,
            "runs": len(rows),
            "tokens": sum(r["input"] + r["cacheRead"] + r["cacheCreate"] + r["output"] for r in rows),
            "weighted": sum(r["weighted"] for r in rows),
            "weightedPct": pct(sum(r["weighted"] for r in rows), total_weight),
        }
        for name, rows in groups.items()
    ]
    return sorted(named, key=lambda r: -r["weighted"])


def render(report: dict) -> str:
    period = report["period"]
    lines = [
        f"常駐文書と単発の大口（{period['since']} 〜 {period['until']}）",
        "",
        "1. 常駐文書（持ち場・エージェントの種類・文書ごと）",
        "| 持ち場 | 種類 | 区分 | ファイル | 本数 | 平均バイト |",
        "| --- | --- | --- | --- | ---: | ---: |",
    ]
    lines += [
        f"| {r['scope']} | {r['agentType']} | {r['kind']} | {r['name']} | {r['loads']:,} | {r['meanBytes']:,} |"
        for r in report["resident"]
    ]
    b = report["bursts"]
    lines += [
        "",
        f"2. 単発の大口（ワークフロー 1 回の実行が期間の換算の {b['thresholdPct']}% 以上。ちょうどを含む）",
        "| 実行 | プラグイン | エージェント | ステップ | 読み込み | キャッシュ読み | 作成 | 出力 | 換算% |",
        "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    lines += [
        f"| {r['run']} | {', '.join(r['plugins'])} | {r['agents']} | {r['steps']:,} | {r['input']:,} | "
        f"{r['cacheRead']:,} | {r['cacheCreate']:,} | {r['output']:,} | {r['weightedPct']} |"
        for r in b["bursts"]
    ]
    lines += [f"恒常的なワークフロー（{b['steadyWorkflowRuns']} 回）{b['steadyWorkflowPct']}%、ほかの持ち場 {b['otherScopesPct']}%"]
    return "\n".join(lines)


def collect_bursts(args: argparse.Namespace, days: list[str]) -> dict | None:
    """期間の単発の大口（build_bursts の形）。transcript が1本も読めなければ None。

    args は home・projects_dir・project を持つ（summarize_usage.py からも呼ぶ）。
    """
    transcripts = read_period_transcripts(args, days)
    return None if transcripts is None else build_bursts(transcripts["runs"], transcripts["agents"], transcripts["total"])


def read_period_transcripts(args: argparse.Namespace, days: list[str]) -> dict | None:
    """期間の常駐文書の行・ワークフローの実行ごとのステップと記録の本数・全持ち場の換算の和。transcript が無ければ None。"""
    session_ids = {str(r["sessionId"]) for r in read_turn_records(resolve_home(args.home), days)["records"] if r.get("sessionId")}
    since, until = date.fromisoformat(days[0]), date.fromisoformat(days[-1])
    found = find_session_transcripts(resolve_projects_dir(args.projects_dir), args.project, session_ids)
    if not found:
        return None
    items: list[tuple[str, str, str, str, int]] = []
    runs: dict[str, list[Step]] = {}
    agents: dict[str, int] = defaultdict(int)
    total = 0.0
    for path, scope in found:
        transcript = read_transcript(path, scope)
        steps = [s for s in transcript.steps if in_period(s.time, since, until)]
        total += sum(w for s in steps if (w := weight(s)) is not None)
        agent_type = read_agent_type(path) if scope != MAIN else ""
        items += [(scope, agent_type, k, n, size) for k, n, size, t in transcript.attachments if in_period(t, since, until)]
        if scope == WORKFLOW and steps:
            run_id = f"{path.parent.parent.parent.parent.name[:8]}/{path.parent.name}"
            runs.setdefault(run_id, []).extend(steps)
            agents[run_id] += 1
    return {"items": items, "runs": runs, "agents": agents, "total": total}


def main() -> int:
    parser = argparse.ArgumentParser(description="常駐文書の本数と大きさ、単発の大口を数える")
    add_period_arguments(parser)
    args = parser.parse_args()
    days = resolve_days(args)
    transcripts = read_period_transcripts(args, days) or {"items": [], "runs": {}, "agents": {}, "total": 0.0}
    report = {
        "period": {"since": days[0], "until": days[-1]},
        "resident": build_resident(transcripts["items"]),
        "bursts": build_bursts(transcripts["runs"], transcripts["agents"], transcripts["total"]),
    }
    print(json.dumps(report, ensure_ascii=False, indent=2) if args.json else render(report))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
