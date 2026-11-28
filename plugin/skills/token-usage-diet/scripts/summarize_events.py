#!/usr/bin/env python3
"""ToolSearch・自動判定の拒否・Skill・tsukumo のツールの回数を、transcript から数える。

読むのは数と名前だけ。拒否は tool_result の頭の定型文に一致するかだけで種類を分け、理由の文と入力の中身は出さない。
ToolSearch の query は `select:` で名前を指した形だけ名前を数え、語で探した形は回数だけ。
どこにも書かず、どこへも送らない。

使い方:
    python3 summarize_events.py --days 7
    python3 summarize_events.py --since 2026-11-21 --until 2026-11-27 --json
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter, defaultdict
from datetime import date

from summarize_records import read_turn_records, resolve_days, resolve_home
from summarize_scopes import SCOPES, in_period
from summarize_subagent_steps import resolve_projects_dir
from summarize_transcripts import Step, find_session_transcripts, read_transcript

TSUKUMO_PREFIX = "mcp__tsukumo__"
NAME_PATTERN = re.compile(r"^[\w.:\-]{1,80}$")
HOOK_CHANGED = re.compile(r"^The server-side auto mode classifier gave no verdict for (\S+?): a hook changed")
COLLATERAL = re.compile(r"^The server-side auto mode classifier gave no verdict for (\S+?): another call in this")
SKIPPED = "The server-side auto mode classifier gave no verdict (it skipped this action)"
CLASSIFIER = re.compile(r"^Permission for this action was denied by the Claude Code auto mode classifier\. Reason: \[(?:([\w\- ]{1,40})\]|([\w\-]+))")


def denial_kind(head: str) -> tuple[str, str]:
    """エラーの tool_result の頭から (種類, ツール名)。定型文でなければ ("", "")。理由の文は取らない。"""
    for pattern, kind in ((HOOK_CHANGED, "hook-changed"), (COLLATERAL, "collateral")):
        found = pattern.match(head)
        if found:
            return kind, safe_name(found.group(1))
    if head.startswith(SKIPPED):
        return "skipped", ""
    found = CLASSIFIER.match(head)
    if found:
        return f"classifier:{found.group(1) or found.group(2)}", ""
    return "", ""


def safe_name(name: str) -> str:
    return name if NAME_PATTERN.match(name) else "(other)"


def classify_event_input(block: dict) -> str:
    tool_input = block.get("input")
    if not isinstance(tool_input, dict):
        return ""
    if block.get("name") == "ToolSearch":
        query = tool_input.get("query")
        if isinstance(query, str) and query.startswith("select:"):
            names = [safe_name(n.strip()) for n in query[len("select:") :].split(",") if n.strip()]
            return "ToolSearch:select:" + ",".join(names)
        return "ToolSearch:keyword"
    if block.get("name") == "Skill":
        return "Skill:" + safe_name(str(tool_input.get("skill") or ""))
    return ""


def build_events(runs: list[list[Step]]) -> dict:
    searches: Counter[str] = Counter()
    searched: Counter[str] = Counter()
    kinds: Counter[str] = Counter()
    denied_tools: Counter[str] = Counter()
    denied_scopes: dict[str, Counter[str]] = defaultdict(Counter)
    skills: Counter[str] = Counter()
    tsukumo: Counter[str] = Counter()
    for run in runs:
        for step in run:
            for (name, _), hint in zip(step.tools, step.hints):
                if name == "ToolSearch":
                    searches[step.scope] += 1
                    if hint.startswith("ToolSearch:select:"):
                        searched.update(hint[len("ToolSearch:select:") :].split(","))
                elif name == "Skill" and hint.startswith("Skill:"):
                    skills[hint[len("Skill:") :]] += 1
                if name.startswith(TSUKUMO_PREFIX):
                    tsukumo[name] += 1
            for kind, tool in step.denials:
                kinds[kind] += 1
                denied_tools[f"{kind} / {tool or '(不明)'}"] += 1
                denied_scopes[step.scope][kind] += 1
    return {
        "toolSearch": {"byScope": {s: searches[s] for s in SCOPES}, "selectedNames": dict(searched.most_common())},
        "denials": {
            "byKind": dict(kinds.most_common()),
            "byTool": dict(denied_tools.most_common()),
            "byScope": {s: dict(denied_scopes[s]) for s in SCOPES},
        },
        "skills": dict(skills.most_common()),
        "tsukumoTools": dict(tsukumo.most_common()),
    }


def render_events(report: dict) -> str:
    period = report["period"]
    search = report["events"]["toolSearch"]
    lines = [
        f"ツールの出来事（{period['since']} 〜 {period['until']}）",
        "",
        "1. ToolSearch（持ち場ごとの回数）",
        "| 持ち場 | 回数 |",
        "| --- | ---: |",
    ]
    lines += [f"| {s} | {n:,} |" for s, n in search["byScope"].items()]
    lines += ["", "名前を指して引いたツール（語で探した形の語は出さない）", "| ツール | 回数 |", "| --- | ---: |"]
    lines += [f"| {n} | {c:,} |" for n, c in search["selectedNames"].items()]
    denials = report["events"]["denials"]
    lines += ["", "2. 自動判定の拒否（種類ごと）", "| 種類 | 回数 |", "| --- | ---: |"]
    lines += [f"| {k} | {c:,} |" for k, c in denials["byKind"].items()]
    lines += ["", "種類とツールごと", "| 種類 / ツール | 回数 |", "| --- | ---: |"]
    lines += [f"| {k} | {c:,} |" for k, c in denials["byTool"].items()]
    lines += ["", "持ち場ごと", "| 持ち場 | 種類 | 回数 |", "| --- | --- | ---: |"]
    lines += [f"| {s} | {k} | {c:,} |" for s, row in denials["byScope"].items() for k, c in row.items()]
    lines += ["", "3. Skill で呼んだスキル", "| スキル | 回数 |", "| --- | ---: |"]
    lines += [f"| {n} | {c:,} |" for n, c in report["events"]["skills"].items()]
    lines += ["入力欄から `/名前` で直接起こした分はここに入らない。", ""]
    lines += ["4. tsukumo のツール", "| ツール | 回数 |", "| --- | ---: |"]
    lines += [f"| {n} | {c:,} |" for n, c in report["events"]["tsukumoTools"].items()]
    return "\n".join(lines)


def collect_runs(args: argparse.Namespace, days: list[str], reader=read_transcript, **kwargs) -> tuple[int, list[list[Step]]]:
    session_ids = {str(r["sessionId"]) for r in read_turn_records(resolve_home(args.home), days)["records"] if r.get("sessionId")}
    since, until = date.fromisoformat(days[0]), date.fromisoformat(days[-1])
    runs: list[list[Step]] = []
    for path, scope in find_session_transcripts(resolve_projects_dir(args.projects_dir), args.project, session_ids):
        steps = [s for s in reader(path, scope, **kwargs).steps if in_period(s.time, since, until)]
        if steps:
            runs.append(steps)
    return len(session_ids), runs


def add_period_arguments(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--days", type=int, default=7, help="直近の日数（既定 7）")
    parser.add_argument("--since", help="開始日 YYYY-MM-DD（--days より優先）")
    parser.add_argument("--until", help="終了日 YYYY-MM-DD（既定は今日）")
    parser.add_argument("--home", help="記録の置き場（既定 ~/.tsukumo）")
    parser.add_argument("--projects-dir", help="transcript の置き場（既定 ~/.claude/projects）")
    parser.add_argument("--project", default="tsukumo", help="記録が無いときだけ使う、プロジェクトのディレクトリ名の語")
    parser.add_argument("--json", action="store_true", help="集計を JSON で出す")


def main() -> int:
    parser = argparse.ArgumentParser(description="ToolSearch・拒否・Skill・tsukumo のツールの回数を数える")
    add_period_arguments(parser)
    args = parser.parse_args()
    days = resolve_days(args)
    sessions, runs = collect_runs(args, days, classify=classify_event_input, denial_kind=denial_kind)
    report = {"period": {"since": days[0], "until": days[-1]}, "sessions": sessions, "events": build_events(runs)}
    print(json.dumps(report, ensure_ascii=False, indent=2) if args.json else render_events(report))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
