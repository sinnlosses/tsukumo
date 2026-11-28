"""Claude Code の transcript を、数と名前だけのステップの並びとして読む。

読むのは行の type・timestamp、assistant の message.id・model・usage、ツールの呼び出しの名前、
Bash の command の先頭の語、圧縮の境界の compactMetadata の数、agent-*.meta.json の agentType に加え、
ツールの結果を呼び出しへ結ぶ tool_use の id と tool_result の tool_use_id、結果の content を JSON にしたバイト長（長さだけを測る）、
classify を渡されたときに分類の関数へそのまま渡す tool_use の input（分類の結果の短いラベルだけを残す）だけ。
denial_kind を渡されたときだけ、エラーの tool_result の頭 120 字（分類の結果の種類とツール名だけを残す）、
依頼文・応答・ツールの結果の中身は保持せず、出力にも出さない。どこにも書かず、どこへも送らない。
"""

from __future__ import annotations

import json
import math
import re
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import date, datetime
from pathlib import Path

MAIN = "main"
AGENT = "agent"
WORKFLOW = "workflow"

ROW_PATTERN = re.compile(r'"type"\s*:\s*"(assistant|user|attachment)"|compact_boundary')
RESIDENT_KINDS = ("instructions", "skill_listing", "nested_memory")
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
    denials: tuple[tuple[str, str], ...] = ()

    @property
    def context(self) -> int:
        return self.input + self.cache_read + self.cache_5m + self.cache_1h


@dataclass(frozen=True)
class Transcript:
    steps: tuple[Step, ...]
    compactions: tuple[tuple[str, int, int, str], ...]
    attachments: tuple[tuple[str, str, int, str], ...] = ()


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


def read_transcript(
    path: Path,
    scope: str,
    classify: Callable[[dict], str] | None = None,
    denial_kind: Callable[[str], tuple[str, str]] | None = None,
) -> Transcript:
    """1本の transcript から、ステップ（assistant の行を message.id で束ねたもの）と圧縮の境界を返す。

    denial_kind を渡すと、is_error が真で content が文字列の tool_result の頭 120 字だけを渡し、
    返った (種類, ツール名) をステップの denials に積む（種類が空なら積まない）。頭より後ろは保持しない。
    """
    agent_type = read_agent_type(path) if scope != MAIN else ""
    usages: dict[str, dict] = {}
    models: dict[str, str] = {}
    times: dict[str, str] = {}
    calls: dict[str, list[tuple[str, str]]] = defaultdict(list)
    hints: dict[str, list[str]] = defaultdict(list)
    result_bytes: dict[str, int] = defaultdict(int)
    owner: dict[str, str] = {}
    call_names: dict[str, str] = {}
    denials: dict[str, list[tuple[str, str]]] = defaultdict(list)
    order: list[str] = []
    compactions: list[tuple[str, int, int, str]] = []
    attachments: list[tuple[str, str, int, str]] = []
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return Transcript((), (), ())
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
        if kind == "attachment":
            attachments += resident_items(entry)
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
                    call_names[str(block.get("id"))] = str(block.get("name"))
        elif kind == "user" and isinstance(content, list):
            for block in content:
                if isinstance(block, dict) and block.get("type") == "tool_result":
                    target = owner.get(str(block.get("tool_use_id")))
                    if target is not None:
                        result_bytes[target] += len(json.dumps(block.get("content"), ensure_ascii=False).encode("utf-8"))
                        if denial_kind and block.get("is_error") is True and isinstance(block.get("content"), str):
                            kind, name = denial_kind(block["content"][:120])
                            if kind:
                                denials[target].append((kind, name or call_names.get(str(block.get("tool_use_id")), "")))
    steps = tuple(
        replace(
            to_step(scope, agent_type, models[i], usages[i], tuple(calls[i]), times[i], result_bytes[i], tuple(hints[i])),
            denials=tuple(denials[i]),
        )
        for i in order
    )
    return Transcript(steps, tuple(compactions), tuple(attachments))


def resident_items(entry: dict) -> list[tuple[str, str, int, str]]:
    """attachment の行から (種類, basename, content の UTF-8 バイト数, 時刻)。中身は長さだけ測って捨てる。"""
    body = entry.get("attachment")
    kind = body.get("type") if isinstance(body, dict) else None
    if kind not in RESIDENT_KINDS:
        return []
    time = str(entry.get("timestamp") or "")
    if kind == "skill_listing":
        return [(kind, kind, text_bytes(body.get("content")), time)]
    if kind == "nested_memory":
        content = body.get("content")
        return [(kind, Path(str(body.get("path") or "")).name, text_bytes(content.get("content") if isinstance(content, dict) else content), time)]
    files = body.get("files")
    return [
        (kind, Path(str(f.get("path") or "")).name, text_bytes(f.get("content")), time)
        for f in (files if isinstance(files, list) else [])
        if isinstance(f, dict)
    ]


def text_bytes(value: object) -> int:
    return len(value.encode("utf-8")) if isinstance(value, str) else 0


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
