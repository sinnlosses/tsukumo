"""API 単価換算の割合（単価の表・検算・種類の内訳・キャッシュ読みの平均単価）。

出力にドルの額は入れない（比率・倍率・行数・トークン数だけ）。記録の costUsd は分母と検算にだけ使う。
"""

from __future__ import annotations

# 取得日 2026-11-28。単価は /claude-api スキルの単価表（SKILL.md「Current Models」、shared/models.md、
# shared/prompt-caching.md「Economics」）から写した。表に倍率の記載が無いモデルの
# キャッシュ読み・書き込みは標準の倍率（読み 0.1 倍、5 分書き 1.25 倍、1 時間書き 2 倍）で導いた。
# 古くなる。cross_check の警告が出たら写し直す。
PRICE_SOURCE = {
    "source": "/claude-api スキルの単価表（100 万トークンあたり。倍率の記載が無いものは標準の倍率で導出）",
    "retrievedAt": "2026-11-28",
}

# モデル名の頭の一致（長い頭が先に当たる）。Haiku 5.5 は 10 万トークン超で単価が変わるので載せない。
PRICE_TABLE: dict[str, dict[str, float]] = {
    "claude-fable-5-2": {"input": 8.0, "cacheRead": 0.2, "cacheWrite5m": 10.0, "cacheWrite1h": 16.0, "output": 40.0},
    "claude-mythos-5-2": {"input": 8.0, "cacheRead": 0.2, "cacheWrite5m": 10.0, "cacheWrite1h": 16.0, "output": 40.0},
    "claude-fable-5-1": {"input": 10.0, "cacheRead": 0.25, "cacheWrite5m": 12.5, "cacheWrite1h": 20.0, "output": 50.0},
    "claude-mythos-5-1": {"input": 10.0, "cacheRead": 0.25, "cacheWrite5m": 12.5, "cacheWrite1h": 20.0, "output": 50.0},
    "claude-fable-5": {"input": 10.0, "cacheRead": 1.0, "cacheWrite5m": 12.5, "cacheWrite1h": 20.0, "output": 50.0},
    "claude-mythos-5": {"input": 10.0, "cacheRead": 1.0, "cacheWrite5m": 12.5, "cacheWrite1h": 20.0, "output": 50.0},
    "claude-opus-5-5": {"input": 4.0, "cacheRead": 0.2, "cacheWrite5m": 5.0, "cacheWrite1h": 8.0, "output": 20.0},
    "claude-opus-5": {"input": 5.0, "cacheRead": 0.5, "cacheWrite5m": 6.25, "cacheWrite1h": 10.0, "output": 25.0},
    "claude-opus-4-8": {"input": 5.0, "cacheRead": 0.5, "cacheWrite5m": 6.25, "cacheWrite1h": 10.0, "output": 25.0},
    "claude-opus-4-7": {"input": 5.0, "cacheRead": 0.5, "cacheWrite5m": 6.25, "cacheWrite1h": 10.0, "output": 25.0},
    "claude-opus-4-6": {"input": 5.0, "cacheRead": 0.5, "cacheWrite5m": 6.25, "cacheWrite1h": 10.0, "output": 25.0},
    "claude-sonnet-5-5": {"input": 2.0, "cacheRead": 0.1, "cacheWrite5m": 2.5, "cacheWrite1h": 4.0, "output": 10.0},
    "claude-sonnet-5": {"input": 2.0, "cacheRead": 0.2, "cacheWrite5m": 2.5, "cacheWrite1h": 4.0, "output": 10.0},
    "claude-sonnet-4-6": {"input": 3.0, "cacheRead": 0.3, "cacheWrite5m": 3.75, "cacheWrite1h": 6.0, "output": 15.0},
    "claude-haiku-4-5": {"input": 1.0, "cacheRead": 0.1, "cacheWrite5m": 1.25, "cacheWrite1h": 2.0, "output": 5.0},
}

# costUsd が単価 × トークンの幅（5 分書きの合計〜1 時間書きの合計）からこの倍率を超えて外れたら警告する。
BAND_LOW = 0.9
BAND_HIGH = 1.1

TOKEN_KEYS = ("inputTokens", "cacheReadInputTokens", "cacheCreationInputTokens", "outputTokens")
PER_MTOK = 1_000_000


def price_of(model: str) -> dict[str, float] | None:
    for prefix in sorted(PRICE_TABLE, key=len, reverse=True):
        if model.startswith(prefix):
            return PRICE_TABLE[prefix]
    return None


def split_models(records: list[dict]) -> tuple[dict[str, dict], dict]:
    """補正後の記録のモデルごとの行を、換算できるものと「換算できないモデル」に分ける。"""
    priced: dict[str, dict] = {}
    unpriced = {"models": [], "rows": 0, "consumedTokens": 0}
    for record in records:
        for usage in record.get("models") or []:
            if not isinstance(usage, dict):
                continue
            name = str(usage.get("model", "unknown"))
            tokens = {k: int(usage.get(k, 0) or 0) for k in TOKEN_KEYS}
            if price_of(name) is None:
                if name not in unpriced["models"]:
                    unpriced["models"].append(name)
                unpriced["rows"] += 1
                unpriced["consumedTokens"] += sum(tokens.values())
                continue
            row = priced.setdefault(name, {k: 0 for k in TOKEN_KEYS} | {"costUsd": 0.0, "rows": 0})
            for key, value in tokens.items():
                row[key] += value
            row["costUsd"] += float(usage.get("costUsd", 0) or 0)
            row["rows"] += 1
    return priced, unpriced


def cross_check(model: str, row: dict) -> dict | None:
    """costUsd を、キャッシュ作成を 5 分・1 時間の単価で数えた 2 つの合計と比べる。比だけを返す。"""
    price = price_of(model)
    if price is None:
        return None
    base = (
        row["inputTokens"] * price["input"]
        + row["cacheReadInputTokens"] * price["cacheRead"]
        + row["outputTokens"] * price["output"]
    ) / PER_MTOK
    creation = row["cacheCreationInputTokens"] / PER_MTOK
    low = base + creation * price["cacheWrite5m"]
    high = base + creation * price["cacheWrite1h"]
    cost = row["costUsd"]
    if not low:
        return {"model": model, "ratioTo5m": None, "ratioTo1h": None, "warning": False}
    return {
        "model": model,
        "ratioTo5m": round(cost / low, 3),
        "ratioTo1h": round(cost / high, 3),
        "warning": cost < BAND_LOW * low or cost > BAND_HIGH * high,
    }


def analyze(records: list[dict]) -> dict:
    """換算に要るものをまとめる。usable は検算の警告が出ていない換算できるモデル。"""
    priced, unpriced = split_models(records)
    checks = [c for name, row in priced.items() if (c := cross_check(name, row))]
    warned = {c["model"] for c in checks if c["warning"]}
    return {
        "priced": priced,
        "usable": {n: r for n, r in priced.items() if n not in warned},
        "pricing": {
            "unconvertible": unpriced,
            "checks": checks,
            "warnings": sorted(warned),
            **PRICE_SOURCE,
        },
    }


def weighted_denominator(model_rows: dict[str, dict]) -> float:
    return sum(row["costUsd"] for row in model_rows.values())


def weighted_type_shares(model_rows: dict[str, dict]) -> dict[str, float | None]:
    """入力・キャッシュ読み・出力は単価 × トークン、キャッシュ作成は costUsd から残りを引いた分で割合（%）にする。"""
    parts = {k: 0.0 for k in TOKEN_KEYS}
    for name, row in model_rows.items():
        price = price_of(name)
        if price is None:
            continue
        known = {
            "inputTokens": row["inputTokens"] * price["input"] / PER_MTOK,
            "cacheReadInputTokens": row["cacheReadInputTokens"] * price["cacheRead"] / PER_MTOK,
            "outputTokens": row["outputTokens"] * price["output"] / PER_MTOK,
        }
        known["cacheCreationInputTokens"] = max(row["costUsd"] - sum(known.values()), 0.0)
        for key, value in known.items():
            parts[key] += value
    total = sum(parts.values())
    return {k: (round(100 * v / total, 2) if total else None) for k, v in parts.items()}


def average_cache_read_price(model_rows: dict[str, dict]) -> float | None:
    """キャッシュ読みのトークン数で重み付けした、1 トークンあたりの平均単価。"""
    tokens = 0
    weighted = 0.0
    for name, row in model_rows.items():
        price = price_of(name)
        if price is None:
            continue
        tokens += row["cacheReadInputTokens"]
        weighted += row["cacheReadInputTokens"] * price["cacheRead"] / PER_MTOK
    return weighted / tokens if tokens else None
