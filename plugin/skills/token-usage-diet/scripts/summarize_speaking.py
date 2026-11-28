"""記録（token-usage/）の speakOnlySteps と progressNudge を、日ごとに数える。数だけを持ち、文面は読まない。"""

from __future__ import annotations

from collections import defaultdict


def speaking_by_day(records: list[dict]) -> list[dict]:
    """at の日付ごとに、speakOnlySteps の合計・ターン数・progressNudge の spoke と silent の件数。欄が無い行は 0。"""
    days: dict[str, dict[str, int]] = defaultdict(lambda: {"turns": 0, "speakOnlySteps": 0, "spoke": 0, "silent": 0})
    for record in records:
        at = record.get("at")
        if not isinstance(at, str) or len(at) < 10:
            continue
        row = days[at[:10]]
        row["turns"] += 1
        steps = record.get("speakOnlySteps")
        row["speakOnlySteps"] += steps if isinstance(steps, int) else 0
        nudge = record.get("progressNudge")
        if nudge in ("spoke", "silent"):
            row[nudge] += 1
    return [{"day": day, **row} for day, row in sorted(days.items())]
