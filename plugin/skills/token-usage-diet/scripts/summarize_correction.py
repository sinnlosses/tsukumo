"""再計上の疑いの行の補正（見積もり）。

続きから起こしたセッションの最初のターンの行は、それまでの累計を含むことがある。
v が 3 以下の行だけを対象に、同じ sessionId の直前までの合計 S を引いた差へ置き換える。
読むだけで、どこにも書かず、どこへも送らない。
"""

from __future__ import annotations

import copy

# 補正にだけ読む、窓の開始日より前の日数（合計には足さない）。
BASELINE_DAYS = 30
# 補正の対象にする最大の版（4 以上は再計上を直したあとの行）。
MAX_CORRECTED_VERSION = 3
# S のキャッシュ読みがこれ未満なら疑わない（短いセッションの誤爆を減らす）。
MIN_PRIOR_CACHE_READ = 1_000_000

COMPARED_KEYS = (
    "inputTokens",
    "outputTokens",
    "cacheReadInputTokens",
    "cacheCreationInputTokens",
)
SUBTRACTED_KEYS = (*COMPARED_KEYS, "thinkingTokens", "costUsd")


def correct_records(window: list[dict], prior: list[dict], baseline_days: int = 0) -> tuple[list[dict], dict]:
    """窓の行を補正して返す。prior は窓より前の行（補正の基準にだけ使う）。"""
    marked = [(row, False) for row in prior] + [(row, True) for row in window]
    sums: dict[str, dict[str, dict]] = {}
    out: list[dict] = []
    replaced = 0
    removed_cache_read = 0
    for record, in_window in marked:
        current = record
        sid = record.get("sessionId")
        models = record.get("models")
        if isinstance(sid, str) and isinstance(models, list):
            prior_sum = sums.get(sid)
            if prior_sum and is_recount(record, prior_sum):
                current, removed = subtract(record, prior_sum)
                if in_window:
                    replaced += 1
                    removed_cache_read += removed
            add_to_sums(sums.setdefault(sid, {}), current)
        if in_window:
            out.append(current)
    info = {
        "replacedRows": replaced,
        "removedCacheReadTokens": removed_cache_read,
        "baselineDaysRead": baseline_days,
    }
    return out, info


def model_rows(record: dict) -> dict[str, dict]:
    rows: dict[str, dict] = {}
    for usage in record.get("models") or []:
        if isinstance(usage, dict):
            rows[str(usage.get("model", "unknown"))] = usage
    return rows


def number(usage: dict, key: str) -> float:
    value = usage.get(key, 0)
    return value if isinstance(value, (int, float)) else 0


def is_recount(record: dict, prior_sum: dict[str, dict]) -> bool:
    version = record.get("v", 1)
    if not isinstance(version, int) or isinstance(version, bool) or version > MAX_CORRECTED_VERSION:
        return False
    if sum(number(u, "cacheReadInputTokens") for u in prior_sum.values()) < MIN_PRIOR_CACHE_READ:
        return False
    rows = model_rows(record)
    for name, total in prior_sum.items():
        row = rows.get(name)
        if row is None:
            return False
        if any(number(row, key) < number(total, key) for key in COMPARED_KEYS):
            return False
    return True


def subtract(record: dict, prior_sum: dict[str, dict]) -> tuple[dict, int]:
    corrected = copy.copy(record)
    models: list = []
    removed = 0
    for usage in record.get("models") or []:
        if not isinstance(usage, dict) or str(usage.get("model", "unknown")) not in prior_sum:
            models.append(usage)
            continue
        total = prior_sum[str(usage.get("model", "unknown"))]
        fresh = dict(usage)
        for key in SUBTRACTED_KEYS:
            if key in usage:
                fresh[key] = max(number(usage, key) - number(total, key), 0)
        removed += int(number(usage, "cacheReadInputTokens") - number(fresh, "cacheReadInputTokens"))
        models.append(fresh)
    corrected["models"] = models
    return corrected, removed


def add_to_sums(sums: dict[str, dict], record: dict) -> None:
    for name, usage in model_rows(record).items():
        total = sums.setdefault(name, {})
        for key in SUBTRACTED_KEYS:
            total[key] = total.get(key, 0) + number(usage, key)
