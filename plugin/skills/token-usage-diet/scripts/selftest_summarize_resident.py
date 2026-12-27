#!/usr/bin/env python3
"""`summarize_resident.py` の自己テスト。

使い方: python3 selftest_summarize_resident.py

標準ライブラリだけで動く。行はすべて架空で、実物の transcript は使わない。
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import summarize_pricing as sp  # noqa: E402
import summarize_resident as sr  # noqa: E402
import summarize_transcripts as st  # noqa: E402
from selftest_summarize_transcripts import assistant, check, failures, put, write_rows  # noqa: E402

LEAK = "LEAK-MARKER-55de"
STAMP = "2026-11-20T10:00:00+09:00"


def attachment(body: dict) -> dict:
    return {"type": "attachment", "timestamp": STAMP, "attachment": body}


def build(root: Path) -> None:
    put(root / "home" / "token-usage" / "2026-11-20.jsonl", json.dumps({"sessionId": "s1", "at": STAMP}) + "\n")
    project = root / "projects" / "-fake-tsukumo-1"
    write_rows(
        project / "s1.jsonl",
        [
            attachment({"type": "instructions", "files": [
                {"path": "/x/AGENTS.md", "type": "Project", "content": LEAK + "a" * 100},
                {"path": "/y/MEMORY.md", "type": "User", "content": "あ" * 10},
            ]}),
            attachment({"type": "skill_listing", "content": LEAK, "skillCount": 3}),
            attachment({"type": "hook_success", "content": LEAK}),
            assistant("m1", []),
        ],
    )
    agent = project / "s1" / "subagents" / "workflows" / "wf_1" / "agent-w1.jsonl"
    write_rows(agent, [attachment({"type": "instructions", "files": [{"path": "/x/AGENTS.md", "content": "b" * 300}]}), assistant("w1", [])])
    put(agent.with_name("agent-w1.meta.json"), json.dumps({"agentType": "fake-plugin:impl"}))


def test_resident(root: Path) -> None:
    print("常駐文書の本数と平均")
    cmd = [sys.executable, os.path.join(HERE, "summarize_resident.py"), "--since", "2026-11-20", "--until", "2026-11-20",
           "--home", str(root / "home"), "--projects-dir", str(root / "projects"), "--json"]
    out = subprocess.run(cmd, capture_output=True, text=True, check=True).stdout
    check("中身の目印が出力に出ない", LEAK not in out)
    rows = {(r["scope"], r["name"]): r for r in json.loads(out)["resident"]}
    agents = rows[("main", "AGENTS.md")]
    check("main の AGENTS.md は 1 本で 100+len(目印) バイト", (agents["loads"], agents["meanBytes"]) == (1, 100 + len(LEAK)), str(agents))
    check("日本語はバイト数で測る", rows[("main", "MEMORY.md")]["meanBytes"] == 30)
    check("ワークフローのエージェントの種類ごとに分かれる", rows[("workflow", "AGENTS.md")]["agentType"] == "fake-plugin:impl" and rows[("workflow", "AGENTS.md")]["meanBytes"] == 300)
    check("スキル一覧は種類の名前で数える", ("main", "skill_listing") in rows and not any(k[1] == LEAK for k in rows))
    check("対象外の attachment は数えない", len(rows) == 4, str(sorted(rows)))


def test_mean() -> None:
    items = [("main", "", "instructions", "AGENTS.md", 100), ("main", "", "instructions", "AGENTS.md", 200)]
    row = sr.build_resident(items)[0]
    check("本数と平均が手計算と合う", (row["loads"], row["meanBytes"]) == (2, 150), str(row))


def fake_step(inputs: int) -> st.Step:
    return st.Step(st.WORKFLOW, "fake-plugin:impl", "fake-model-1", input=inputs, cache_read=0, cache_5m=0, cache_1h=0, output=0, tools=(), time=STAMP)


def test_bursts() -> None:
    print("単発の大口")
    saved = sp.PRICE_TABLE
    sp.PRICE_TABLE = {"fake-model-1": {"input": 1.0, "cacheRead": 0.5, "cacheWrite5m": 2.0, "cacheWrite1h": 3.0, "output": 3.0}}
    try:
        runs = {"wf_at": [fake_step(10_000_000)], "wf_under": [fake_step(9_000_000)], "wf_over": [fake_step(11_000_000)]}
        result = sr.build_bursts(runs, {name: 1 for name in runs}, 100.0, 10.0)
    finally:
        sp.PRICE_TABLE = saved
    names = sorted(r["run"] for r in result["bursts"])
    check("しきい値ちょうど・直上は大口、直下は入らない", names == ["wf_at", "wf_over"], str(names))
    check("恒常分が合計と合う", abs(result["steadyWorkflowPct"] + sum(r["weightedPct"] for r in result["bursts"]) + result["otherScopesPct"] - 100) < 0.2, str(result))
    check("恒常分は大口を外した分", result["steadyWorkflowPct"] == 9.0 and result["steadyWorkflowRuns"] == 1, str(result))
    check("プラグイン名が出る", result["bursts"][0]["plugins"] == ["fake-plugin"])
    by_name = result["byName"]
    check("大口はプラグインの名前ごとに1件に束ねる", [r["name"] for r in by_name] == ["fake-plugin"], str(by_name))
    check("束の回数は大口の実行の数", by_name[0]["runs"] == 2, str(by_name))
    check("束のトークンは大口の 4 種の和（直下の実行を含めない）", by_name[0]["tokens"] == 21_000_000, str(by_name))
    check("束の換算は大口の換算の和", by_name[0]["weighted"] == sum(r["weighted"] for r in result["bursts"]), str(by_name))
    check("束の割合は期間の換算に占める割合", by_name[0]["weightedPct"] == 21.0, str(by_name))


def test_agent_count(root: Path) -> None:
    print("大口のエージェントの数は記録の本数")
    put(root / "home" / "token-usage" / "2026-11-20.jsonl", json.dumps({"sessionId": "s1", "at": STAMP}) + "\n")
    flow = root / "projects" / "-fake-tsukumo-1" / "s1" / "subagents" / "workflows" / "wf_1"
    for name in ("w1", "w2", "w3"):
        # w1 だけ 2 ステップにして、記録の本数（3）とステップ数（4）を違う値にする
        steps = [name, f"{name}-next"] if name == "w1" else [name]
        write_rows(flow / f"agent-{name}.jsonl", [assistant(step, []) for step in steps])
        put(flow / f"agent-{name}.meta.json", json.dumps({"agentType": "fake-plugin:impl"}))
    args = argparse.Namespace(home=str(root / "home"), projects_dir=str(root / "projects"), project="tsukumo")
    saved = sp.PRICE_TABLE
    sp.PRICE_TABLE = {"fake-model-1": {"input": 1.0, "cacheRead": 0.5, "cacheWrite5m": 2.0, "cacheWrite1h": 3.0, "output": 3.0}}
    try:
        result = sr.collect_bursts(args, ["2026-11-20"])
    finally:
        sp.PRICE_TABLE = saved
    agents = [r["agents"] for r in result["bursts"]]
    check("同じ種類のエージェント3件の実行は agents が 3", agents == [3], str(result["bursts"]))
    table = sr.render({"period": {"since": "2026-11-20", "until": "2026-11-20"}, "resident": [], "bursts": result})
    check("表の「エージェント」の列も 3", "| fake-plugin | 3 | 4 |" in table, table)


def main() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        build(Path(tmp))
        test_resident(Path(tmp))
    with tempfile.TemporaryDirectory() as tmp:
        test_agent_count(Path(tmp))
    test_mean()
    test_bursts()
    if failures:
        print(f"\n{len(failures)} 件が落ちた: {failures}")
        return 1
    print("\nすべて通った")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
