import { readdirSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import {
  THROWAWAY_QUERY_FORMAT_VERSION,
  type ThrowawayQueryFootprint,
} from "../../../../src/server/core/query/throwaway-query.ts"
import { createThrowawayQueryLog } from "../../../../src/server/usage/adapter/throwaway-query-log.ts"
import { keysOf, readJsonLines } from "../../../fixture/jsonl.ts"
import { localEpochMs } from "../../../fixture/local-time.ts"
import { expectEveryFieldKept } from "../../../fixture/record-field.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const dir = useTempDir("throwaway-query")

/** 書き込み先（本物の `~/.tsukumo/throwaway-query` の代わり）。 */
function root(): string {
  return join(dir(), "throwaway-query")
}

function answered(dateTime = "2026-09-22T09:00"): ThrowawayQueryFootprint {
  return {
    kind: "welcome-greeting",
    startedAt: localEpochMs(dateTime),
    durationMs: 1200,
    outcome: "success",
    inputTokens: 1030,
    outputTokens: 79,
  }
}

const ABORTED: ThrowawayQueryFootprint = {
  kind: "chat-consolidation",
  startedAt: localEpochMs("2026-09-22T10:00"),
  durationMs: 300,
  outcome: "aborted",
}

describe("createThrowawayQueryLog", () => {
  it("行の鍵は版・種類・開始・所要・結果で、result が届いた回だけ入出力トークンを持つ。渡した足跡の欄は全部残る", async () => {
    const log = createThrowawayQueryLog(root())
    const footprints = [answered(), ABORTED]

    for (const footprint of footprints) {
      log.record(footprint)
    }
    await log.flush()

    const lines = readJsonLines(join(root(), "2026-09-22.jsonl"))
    expect(lines.map(keysOf)).toEqual([
      ["v", "kind", "startedAt", "durationMs", "outcome", "inputTokens", "outputTokens"],
      ["v", "kind", "startedAt", "durationMs", "outcome"],
    ])
    expect(lines[0]).toMatchObject({ v: THROWAWAY_QUERY_FORMAT_VERSION, outcome: "success" })
    expect(JSON.stringify(lines[0])).toMatch(/"startedAt":"2026-09-22T09:00:00[+-]\d{2}:\d{2}"/)
    footprints.forEach((footprint, index) => {
      expectEveryFieldKept(footprint, lines[index])
    })
  })

  it("90日を過ぎた日付のファイルだけを消す", async () => {
    const log = createThrowawayQueryLog(root())
    log.record(answered())
    log.record(answered("2026-09-23T09:00"))
    await log.flush()

    log.pruneExpired("2026-12-22")

    expect(readdirSync(root())).toEqual(["2026-09-23.jsonl"])
  })
})
