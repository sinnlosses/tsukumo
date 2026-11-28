"""Claude Code の transcript を、数と名前だけのステップの並びとして読む。

読むのは行の type・timestamp、assistant の message.id・model・usage、ツールの呼び出しの名前、
Bash の command の先頭の語、圧縮の境界の compactMetadata の数、agent-*.meta.json の agentType に加え、
ツールの結果を呼び出しへ結ぶ tool_use の id と tool_result の tool_use_id、結果の content を JSON にしたバイト長（長さだけを測る）、
classify を渡されたときに分類の関数へそのまま渡す tool_use の input（分類の結果の短いラベルだけを残す）だけ。
依頼文・応答・ツールの結果の中身は保持せず、出力にも出さない。どこにも書かず、どこへも送らない。
"""

from __future__ import annotations

import json
import math
import re
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path

MAIN = "main"
AGENT = "agent"
WORKFLOW = "workflow"

ROW_PATTERN = re.compile(r'"type"\s*:\s*"(assistant|user)"|compact_boundary')
LEADING_CD_PATTERN = re.compile(r"^\s*cd\s+\S+\s*&&\s*")


@dataclass(frozen=True)
class Step:
    scope: str
    agent_type: str
    model: str
    input: int
    cache_read: int
    cache_5m: int
    cache_1h: int
    output: int
    tools: tuple[tuple[str, str], ...]
    time: str
    result_bytes: int = 0
    hints: tuple[str, ...] = ()

    @property
    def context(self) -> int:
        return self.input + self.cache_read + self.cache_5m + self.cache_1h


@dataclass(frozen=True)
class Transcript:
    steps: tuple[Step, ...]
    compactions: tuple[tuple[str, int, int, str], ...]


def find_session_transcripts(projects_dir: Path, project_keyword: str, session_ids: set[str]) -> list[tuple[Path, str]]:
    """(パス, 持ち場) の並び。session_ids が空のときだけプロジェクトのディレクトリ名の語で絞る。"""
    if not projects_dir.is_dir():
        return []
    found: list[tuple[Path, str]] = []
    for project in sorted(p for p in projects_dir.iterdir() if p.is_dir()):
        if not session_ids and project_keyword not in project.name:
            continue
        ids = session_ids or {p.stem for p in project.glob("*.jsonl")} | {p.name for p in project.iterdir() if p.is_dir()}
        for session_id in sorted(ids):
            main = project / f"{session_id}.jsonl"
            if main.is_file():
                found.append((main, MAIN))
            subagents = project / session_id / "subagents"
            found += [(p, AGENT) for p in sorted(subagents.glob("agent-*.jsonl"))]
            found += [(p, WORKFLOW) for p in sorted(subagents.glob("workflows/wf_*/agent-*.jsonl"))]
    return found


def read_transcript(path: Path, scope: str, classify: Callable[[dict], str] | None = None) -> Transcript:
    """1本の transcript から、ステップ（assistant の行を message.id で束ねたもの）と圧縮の境界を返す。"""
    agent_type = read_agent_type(path) if scope != MAIN else ""
    usages: dict[str, dict] = {}
    models: dict[str, str] = {}
    times: dict[str, str] = {}
    calls: dict[str, list[tuple[str, str]]] = defaultdict(list)
    hints: dict[str, list[str]] = defaultdict(list)
    result_bytes: dict[str, int] = defaultdict(int)
    owner: dict[str, str] = {}
    order: list[str] = []
    compactions: list[tuple[str, int, int, str]] = []
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return Transcript((), ())
    for line in lines:
        if not ROW_PATTERN.search(line):
            continue
        try:
            entry = json.loads(line)
        except json.JSONDecodeError:
            continue
        kind = entry.get("type")
        if kind == "system" and entry.get("subtype") == "compact_boundary":
            meta = entry.get("compactMetadata")
            if isinstance(meta, dict):
                compactions.append(
                    (
                        str(meta.get("trigger")),
                        int(meta.get("preTokens") or 0),
                        int(meta.get("postTokens") or 0),
                        str(entry.get("timestamp") or ""),
                    )
                )
            continue
        message = entry.get("message")
        if not isinstance(message, dict):
            continue
        content = message.get("content")
        if kind == "assistant" and isinstance(message.get("usage"), dict):
            step_id = message.get("id") or entry.get("uuid")
            if not isinstance(step_id, str):
                continue
            if step_id not in usages:
                order.append(step_id)
                times[step_id] = str(entry.get("timestamp") or "")
            usages[step_id] = message["usage"]
            models[step_id] = str(message.get("model") or "")
            for block in content if isinstance(content, list) else []:
                if isinstance(block, dict) and block.get("type") == "tool_use":
                    calls[step_id].append((str(block.get("name")), bash_first_word(block)))
                    hints[step_id].append(classify(block) if classify else "")
                    owner[str(block.get("id"))] = step_id
        elif kind == "user" and isinstance(content, list):
            for block in content:
                if isinstance(block, dict) and block.get("type") == "tool_result":
                    target = owner.get(str(block.get("tool_use_id")))
                    if target is not None:
                        result_bytes[target] += len(json.dumps(block.get("content"), ensure_ascii=False).encode("utf-8"))
    steps = tuple(
        to_step(scope, agent_type, models[i], usages[i], tuple(calls[i]), times[i], result_bytes[i], tuple(hints[i]))
        for i in order
    )
    return Transcript(steps, tuple(compactions))


def to_step(
    scope: str, agent_type: str, model: str, usage: dict, tools: tuple, time: str, result_bytes: int, hints: tuple
) -> Step:
    created = usage.get("cache_creation")
    created_5m = int(usage.get("cache_creation_input_tokens") or 0)
    created_1h = 0
    if isinstance(created, dict):
        created_5m = int(created.get("ephemeral_5m_input_tokens") or 0)
        created_1h = int(created.get("ephemeral_1h_input_tokens") or 0)
    return Step(
        scope=scope,
        agent_type=agent_type,
        model=model,
        input=int(usage.get("input_tokens") or 0),
        cache_read=int(usage.get("cache_read_input_tokens") or 0),
        cache_5m=created_5m,
        cache_1h=created_1h,
        output=int(usage.get("output_tokens") or 0),
        tools=tools,
        time=time,
        result_bytes=result_bytes,
        hints=hints,
    )


def bash_first_word(block: dict) -> str:
    tool_input = block.get("input")
    if block.get("name") != "Bash" or not isinstance(tool_input, dict):
        return ""
    words = LEADING_CD_PATTERN.sub("", str(tool_input.get("command") or "")).split()
    return words[0] if words else ""


def read_agent_type(path: Path) -> str:
    try:
        meta = json.loads(path.with_name(path.stem + ".meta.json").read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return ""
    return str(meta.get("agentType") or "") if isinstance(meta, dict) else ""


def local_day(timestamp: object) -> date | None:
    if not isinstance(timestamp, str):
        return None
    try:
        return datetime.fromisoformat(timestamp.replace("Z", "+00:00")).astimezone().date()
    except ValueError:
        return None


def percentile(values: list[int], ratio: float) -> int:
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, math.ceil(len(ordered) * ratio) - 1)]
