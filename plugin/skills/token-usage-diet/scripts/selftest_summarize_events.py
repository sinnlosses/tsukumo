#!/usr/bin/env python3
"""`summarize_events.py` の自己テスト。

使い方: python3 selftest_summarize_events.py

標準ライブラリだけで動く。行はすべて架空で、実物の transcript は使わない。
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import summarize_events as se  # noqa: E402
from selftest_summarize_transcripts import assistant, check, failures, put, write_rows  # noqa: E402

LEAK = "LEAK-MARKER-91bc"
STAMP = "2026-11-20T10:00:00+09:00"
GATE = "The server-side auto mode classifier gave no verdict"


def error_result(msg_id: str, text: str) -> dict:
    block = {"type": "tool_result", "tool_use_id": f"{msg_id}-0", "is_error": True, "content": text}
    return {"type": "user", "message": {"content": [block]}}


def build(root: Path) -> Path:
    home = root / "home"
    put(home / "token-usage" / "2026-11-20.jsonl", json.dumps({"sessionId": "s1", "at": STAMP}) + "\n")
    project = root / "projects" / "-fake-tsukumo-1"
    rows = [
        assistant("a1", [("Bash", {"command": "x"})]),
        error_result("a1", f"{GATE} for Bash: a hook changed this call's input {LEAK}"),
        assistant("a2", [("mcp__tsukumo__phase_result", {})]),
        error_result("a2", f"{GATE} for mcp__tsukumo__phase_result: another call in this response was changed {LEAK}"),
        assistant("a3", [("Agent", {})]),
        error_result("a3", f"{GATE} (it skipped this action) {LEAK}"),
        assistant("a4", [("Bash", {})]),
        error_result("a4", f"Permission for this action was denied by the Claude Code auto mode classifier. Reason: [Scope Escalation] {LEAK}"),
        assistant("a5", [("Bash", {})]),
        error_result("a5", f"Exit code 1 {LEAK}"),
        assistant("a6", [("ToolSearch", {"query": "select:Monitor,TaskStop"})]),
        assistant("a7", [("ToolSearch", {"query": f"notebook {LEAK}"})]),
        assistant("a8", [("ToolSearch", {"query": f"+slack {LEAK}", "max_results": 3})]),
        assistant("a9", [("Skill", {"skill": "impeccable", "args": LEAK})]),
        assistant("a10", [("Skill", {"skill": "impeccable"})]),
    ]
    write_rows(project / "s1.jsonl", rows)
    return root


def run_events(root: Path) -> dict:
    cmd = [sys.executable, os.path.join(HERE, "summarize_events.py"), "--since", "2026-11-20", "--until", "2026-11-20",
           "--home", str(root / "home"), "--projects-dir", str(root / "projects"), "--json"]
    out = subprocess.run(cmd, capture_output=True, text=True, check=True).stdout
    check("--json の出力全体に目印が無い", LEAK not in out and "notebook" not in out and "slack" not in out and "Scope Escalation" not in out.replace("classifier:Scope Escalation", ""))
    return json.loads(out)["events"]


def test_denial_kinds(events: dict) -> None:
    print("拒否の4種類")
    kinds = events["denials"]["byKind"]
    check("4種類が1回ずつ分かれ、定型文でないエラーは数えない", kinds == {
        "hook-changed": 1, "collateral": 1, "skipped": 1, "classifier:Scope Escalation": 1}, str(kinds))
    by_tool = events["denials"]["byTool"]
    check("ツールごとに数える", by_tool.get("hook-changed / Bash") == 1 and by_tool.get("collateral / mcp__tsukumo__phase_result") == 1
          and by_tool.get("skipped / Agent") == 1, str(by_tool))
    check("持ち場ごとに数える", events["denials"]["byScope"]["main"]["skipped"] == 1)


def test_signals(events: dict) -> None:
    print("ToolSearch・Skill・tsukumo のツール")
    search = events["toolSearch"]
    check("ToolSearch の回数", search["byScope"]["main"] == 3, str(search))
    check("select: の名前だけが数えられる", search["selectedNames"] == {"Monitor": 1, "TaskStop": 1}, str(search))
    check("Skill のスキル名", events["skills"] == {"impeccable": 2}, str(events["skills"]))
    check("tsukumo のツール名", events["tsukumoTools"] == {"mcp__tsukumo__phase_result": 1}, str(events["tsukumoTools"]))


def test_denial_kind_unit() -> None:
    print("denial_kind の単体")
    check("定型文でなければ空", se.denial_kind("Exit code 1") == ("", ""))
    check("区分が ] 無しなら語だけ", se.denial_kind("Permission for this action was denied by the Claude Code auto mode classifier. Reason: [Risk-X rest")[0] == "classifier:Risk-X")


def main() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        events = run_events(build(Path(tmp)))
        test_denial_kinds(events)
        test_signals(events)
    test_denial_kind_unit()
    if failures:
        print(f"\n{len(failures)} 件が落ちた: {failures}")
        return 1
    print("\nすべて通った")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
