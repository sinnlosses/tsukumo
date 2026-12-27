"""期間の引数と、記録（token-usage/ と context-usage/）の置き場の解決と読み込み。

読むだけで、どこにも書かず、どこへも送らない。
"""

from __future__ import annotations

import argparse
import json
import os
from datetime import date, timedelta
from pathlib import Path


def resolve_home(explicit: str | None) -> Path:
    if explicit:
        return Path(explicit).expanduser()
    from_env = os.environ.get("TSUKUMO_HOME")
    if from_env:
        return Path(from_env).expanduser()
    return Path.home() / ".tsukumo"


def add_period_arguments(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--days", type=int, default=7, help="直近の日数（既定 7）")
    parser.add_argument("--since", help="開始日 YYYY-MM-DD（--days より優先）")
    parser.add_argument("--until", help="終了日 YYYY-MM-DD（既定は今日）")
    parser.add_argument("--home", help="記録の置き場（既定 ~/.tsukumo）")
    parser.add_argument("--projects-dir", help="transcript の置き場（既定 ~/.claude/projects）")
    parser.add_argument("--project", default="tsukumo", help="記録が無いときだけ使う、プロジェクトのディレクトリ名の語")
    parser.add_argument("--json", action="store_true", help="集計を JSON で出す")


def resolve_days(args: argparse.Namespace) -> list[str]:
    until = date.fromisoformat(args.until) if args.until else date.today()
    if args.since:
        since = date.fromisoformat(args.since)
    else:
        since = until - timedelta(days=max(args.days, 1) - 1)
    if since > until:
        since, until = until, since
    span = (until - since).days + 1
    return [(since + timedelta(days=i)).isoformat() for i in range(span)]


def resolve_prior_days(days: list[str], count: int) -> list[str]:
    """窓の開始日の前 count 日（古い順）。補正の基準を作るためだけに読む。"""
    first = date.fromisoformat(days[0])
    return [(first - timedelta(days=count - i)).isoformat() for i in range(count)]


def is_fake(record: object) -> bool:
    return isinstance(record, dict) and record.get("sessionId") == "fake-session"


def read_daily_lines(directory: Path, days: list[str]) -> tuple[list[str], list[str], list, int]:
    """日ごとの JSONL を読み、(読めた日, 無い日, 行, 壊れた行の数) を返す。行は空行・壊れた行・架空の行を除く。"""
    found_days: list[str] = []
    missing_days: list[str] = []
    rows: list = []
    broken = 0
    for day in days:
        path = directory / f"{day}.jsonl"
        if not path.exists():
            missing_days.append(day)
            continue
        found_days.append(day)
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                record = json.loads(line)
            except json.JSONDecodeError:
                broken += 1
                continue
            if not is_fake(record):
                rows.append(record)
    return found_days, missing_days, rows, broken


def read_turn_records(home: Path, days: list[str]) -> dict:
    """1行 = 1ターン。v=1 の行は breakdown を持たないので、合計だけ使える行として扱う。"""
    found_days, missing_days, rows, broken = read_daily_lines(home / "token-usage", days)
    return {
        "found_days": found_days,
        "missing_days": missing_days,
        "records": rows,
        "broken_lines": broken,
    }


def read_session_records(home: Path, days: list[str]) -> dict:
    """1行 = 1セッション。同じ sessionId が複数行あるので、最後の行だけを採る。"""
    found_days, missing_days, rows, broken = read_daily_lines(home / "context-usage", days)
    by_session: dict[str, dict] = {}
    for record in rows:
        if isinstance(record.get("usage"), dict):
            by_session[str(record.get("sessionId"))] = record
    return {
        "found_days": found_days,
        "missing_days": missing_days,
        "lines": len(rows),
        "sessions": list(by_session.values()),
        "broken_lines": broken,
    }
