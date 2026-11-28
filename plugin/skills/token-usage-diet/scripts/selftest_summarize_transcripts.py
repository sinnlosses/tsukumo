#!/usr/bin/env python3
"""`summarize_transcripts.py` と、それを使う集計の自己テスト。

使い方: python3 selftest_summarize_transcripts.py

標準ライブラリだけで動く。行はすべて架空で、実物の transcript は使わない。
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
from dataclasses import asdict
from datetime import date
from pathlib import Path

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import summarize_pricing as sp  # noqa: E402
import summarize_scopes as ss  # noqa: E402
import summarize_subagent_steps as sss  # noqa: E402
import summarize_transcripts as st  # noqa: E402

failures: list[str] = []
MARKER = "SECRET-MARKER-7f3a"


def check(label: str, cond: bool, detail: str = "") -> None:
    if cond:
        print(f"  ok   {label}")
    else:
        print(f"  FAIL {label}{(': ' + detail) if detail else ''}")
        failures.append(label)


def assistant(msg_id: str, tools: list[tuple[str, dict]], read: int = 100, time: str = "2026-11-20T10:00:00+09:00") -> dict:
    content = [{"type": "text", "text": MARKER}] + [
        {"type": "tool_use", "id": f"{msg_id}-{i}", "name": name, "input": tool_input}
        for i, (name, tool_input) in enumerate(tools)
    ]
    usage = {
        "input_tokens": 1,
        "cache_read_input_tokens": read,
        "cache_creation_input_tokens": 30,
        "cache_creation": {"ephemeral_5m_input_tokens": 10, "ephemeral_1h_input_tokens": 20},
        "output_tokens": 5,
    }
    return {
        "type": "assistant",
        "timestamp": time,
        "message": {"id": msg_id, "model": "fake-model-1", "usage": usage, "content": content},
    }


def tool_result(msg_id: str) -> dict:
    block = {"type": "tool_result", "tool_use_id": f"{msg_id}-0", "content": MARKER}
    return {"type": "user", "message": {"content": [block]}}


def compact_boundary(trigger: str, pre: int, post: int) -> dict:
    meta = {"trigger": trigger, "preTokens": pre, "postTokens": post}
    return {"type": "system", "subtype": "compact_boundary", "compactMetadata": meta}


def put(path: Path, text: str) -> None:
    os.makedirs(path.parent, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        os.write(fd, text.encode("utf-8"))
    finally:
        os.close(fd)


def write_rows(path: Path, rows: list[dict]) -> None:
    put(path, "\n".join(json.dumps(row) for row in rows) + "\n")


def read_tool(name: str = "Read") -> tuple[str, dict]:
    return (name, {"file_path": f"/x/{MARKER}.ts", "pattern": MARKER})


def build_project(root: Path) -> Path:
    projects = root / "projects"
    project = projects / "-fake-tsukumo-1"
    write_rows(
        project / "s1.jsonl",
        [
            assistant("m1", [read_tool()]),
            assistant("m1", [read_tool()]),
            tool_result("m1"),
            assistant("m2", [("Bash", {"command": f"cd /a && grep {MARKER}"})]),
            compact_boundary("auto", 900, 100),
        ],
    )
    agent = project / "s1" / "subagents" / "agent-a1.jsonl"
    write_rows(agent, [assistant("a1", [read_tool()])])
    put(agent.with_name("agent-a1.meta.json"), json.dumps({"agentType": "fake-reviewer"}))
    flow = project / "s1" / "subagents" / "workflows" / "wf_1" / "agent-w1.jsonl"
    write_rows(flow, [assistant("w1", [])])
    put(flow.with_name("agent-w1.meta.json"), json.dumps({"agentType": "fake-impl"}))
    return projects


def test_steps_scopes_and_types(projects: Path) -> list[st.Transcript]:
    print("ステップの束ね・持ち場・agentType")
    found = st.find_session_transcripts(projects, "tsukumo", {"s1"})
    scopes = sorted(scope for _, scope in found)
    check("3つの持ち場が見つかる", scopes == [st.AGENT, st.MAIN, st.WORKFLOW], str(scopes))
    transcripts = [st.read_transcript(path, scope) for path, scope in found]
    by_scope = {scope: t for (_, scope), t in zip(found, transcripts)}
    main = by_scope[st.MAIN]
    check("同じ id の行が1ステップになる", len(main.steps) == 2, str(len(main.steps)))
    check("Bash の先頭の語だけが残る（cd は外す）", main.steps[1].tools == (("Bash", "grep"),), str(main.steps[1].tools))
    check("キャッシュ作成が5分と1時間に分かれる", (main.steps[0].cache_5m, main.steps[0].cache_1h) == (10, 20))
    check("圧縮の境界が読める", [c[:3] for c in main.compactions] == [("auto", 900, 100)], str(main.compactions))
    check("agentType が引ける", by_scope[st.AGENT].steps[0].agent_type == "fake-reviewer" and by_scope[st.WORKFLOW].steps[0].agent_type == "fake-impl")
    check("main の agentType は空", main.steps[0].agent_type == "")
    check("session_ids が空のときは語で絞る", len(st.find_session_transcripts(projects, "tsukumo", set())) == 3)
    check("語が合わなければ何も無い", st.find_session_transcripts(projects, "zzz", set()) == [])
    return transcripts


def test_no_text_in_output(transcripts: list[st.Transcript]) -> None:
    print("出力に文面が出ない")
    dumped = json.dumps([asdict(t) for t in transcripts], ensure_ascii=False)
    check("Step と Transcript の JSON に目印が無い", MARKER not in dumped)


def test_subagent_finder_includes_workflow(projects: Path) -> None:
    print("summarize_subagent_steps の探し手")
    paths = sss.find_transcripts(projects, "tsukumo")
    names = sorted(p.name for p in paths)
    check("ワークフローのエージェントも返す", names == ["agent-a1.jsonl", "agent-w1.jsonl"], str(names))
    steps = [s for p in paths for s in sss.read_steps(p, date(2026, 11, 1), date(2026, 11, 30))]
    check("両方の歩が数えられる", len(steps) == 2, str(len(steps)))
    report = sss.build_report(date(2026, 11, 1), date(2026, 11, 30), len(paths), [sss.read_steps(p, date(2026, 11, 1), date(2026, 11, 30)) for p in paths])
    check("集計の JSON に目印が無い（実データ）", MARKER not in json.dumps(report, ensure_ascii=False))


def fake_step(scope: str, tools: tuple, model: str = "fake-model-1", read: int = 0, **extra: int) -> st.Step:
    fields = {"input": 0, "cache_5m": 0, "cache_1h": 0, "output": 0} | extra
    return st.Step(scope, "fake-type", model, cache_read=read, tools=tools, time="2026-11-20T10:00:00+09:00", **fields)


def test_scope_tables() -> None:
    print("持ち場と種類の表")
    main_run = [fake_step(st.MAIN, (), input=1_000_000), fake_step(st.MAIN, (), model="unpriced-x", input=5)]
    flow_run = [fake_step(st.WORKFLOW, (), output=1_000_000, read=1_000_000)]
    agent_run = [fake_step(st.AGENT, (), input=10), fake_step(st.AGENT, (), input=30)]
    runs = [main_run, flow_run, agent_run]
    saved = sp.PRICE_TABLE
    sp.PRICE_TABLE = {"fake-model-1": {"input": 1.0, "cacheRead": 0.5, "cacheWrite5m": 2.0, "cacheWrite1h": 3.0, "output": 3.0}}
    try:
        report = ss.build_report(date(2026, 11, 1), date(2026, 11, 30), 1, runs, [])
    finally:
        sp.PRICE_TABLE = saved
    scopes = report["scopes"]
    # 換算: main 1.0、workflow 3.0 + 0.5、agent は微小。分母は 4.5 + 0.00004
    check("持ち場のステップの合計が合う", sum(r["steps"] for r in scopes.values()) == 5)
    check("種類ごとのステップの合計が合う", sum(r["steps"] for r in report["agentTypes"]) == sum(scopes[s]["steps"] for s in (st.AGENT, st.WORKFLOW)))
    check("換算の割合が手計算と合う", scopes[st.WORKFLOW]["weightedPct"] == 77.8 and scopes[st.MAIN]["weightedPct"] == 22.2, str(scopes))
    check("単価が引けないステップは換算外に数える", scopes[st.MAIN]["unpricedSteps"] == 1)
    check("重みなしの割合の合計が100", abs(sum(r["unweightedPct"] for r in scopes.values()) - 100) < 0.2)
    first = {r["scope"]: r["firstContextMean"] for r in report["agentTypes"]}
    check("最初のステップの文脈の平均", first[st.AGENT] == 10, str(first))


def test_composition_and_context() -> None:
    print("ステップの構成と main の文脈長")
    read = (("Read", ""),)
    grep = (("Bash", "grep"),)
    edit = (("Edit", ""),)
    two = (("Read", ""), ("Read", ""))

    def excess(*tool_sets: tuple) -> int:
        return ss.read_run_excess([fake_step(st.MAIN, t) for t in tool_sets])

    check("長さ3の区間は2", excess(read, grep, read) == 2)
    check("別のツールが挟まると切れる", excess(read, read, edit, read, read, read) == 1 + 2)
    check("ツール2件のステップは区間に入らない", excess(read, two, read) == 0)
    check("Bash は探索の語だけが読み取り", excess(read, (("Bash", "pnpm"),)) == 0)
    contexts = [199_999, 200_000, 250_000]
    steps = [fake_step(st.MAIN, (), input=c - 100, read=100) for c in contexts]
    context = ss.main_context([steps], [("auto", 900), ("manual", 100), ("auto", 500)])
    first = context["thresholds"][0]
    check("しきい値ちょうどは含む", first["stepsPct"] == 66.7, str(first))
    check("超過分のキャッシュ読み", first["excessCacheRead"] == 0 + 0 + 100 and context["thresholds"][1]["excessCacheRead"] == 0, str(first))
    check("圧縮の回数と圧縮前", context["compactions"] == {"auto": 2, "manual": 1} and context["preTokens"] == {"median": 500, "min": 100, "max": 900}, str(context))


def main() -> int:
    test_scope_tables()
    test_composition_and_context()
    with tempfile.TemporaryDirectory() as tmp:
        projects = build_project(Path(tmp))
        transcripts = test_steps_scopes_and_types(projects)
        test_no_text_in_output(transcripts)
        test_subagent_finder_includes_workflow(projects)
    if failures:
        print(f"\n{len(failures)} 件が落ちた: {failures}")
        return 1
    print("\nすべて通った")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
