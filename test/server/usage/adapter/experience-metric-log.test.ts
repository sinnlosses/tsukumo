import { appendFileSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { createExperienceMetricLog } from "../../../../src/server/usage/adapter/experience-metric-log.ts"
import {
  type ConclusionEntry,
  type ExperienceMetricEntry,
  type RecoveryEntry,
  splitEntry,
} from "../../../../src/server/usage/core/experience/experience-metric.ts"
import { EXPERIENCE_METRIC_FORMAT_VERSION } from "../../../../src/shared/usage/experience-metric-record.ts"
import { keysOf, readJsonLines } from "../../../fixture/jsonl.ts"
import { localEpochMs } from "../../../fixture/local-time.ts"
import { expectEveryFieldKept } from "../../../fixture/record-field.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const dir = useTempDir("experience-metric")

/** 書き込み先（本物の `~/.tsukumo/experience-metric` の代わり）。 */
function root(): string {
  return join(dir(), "experience-metric")
}

const T0900 = localEpochMs("2026-09-22T09:00")
const SEPTEMBER_22 = { startDate: "2026-09-22", endDate: "2026-09-22" }

function conclusion(when: number = T0900): ConclusionEntry {
  return {
    at: when,
    sessionId: "claude-session-1",
    kind: "conclusion",
    moment: "deliver",
    untilConclusionMs: 95_000,
    askingMs: 12_000,
    askCount: 1,
    delegated: false,
    phaseCount: 0,
    planStopped: false,
  }
}

function recovery(when: number = T0900): RecoveryEntry {
  return {
    at: when,
    sessionId: "claude-session-1",
    kind: "recovery",
    hands: 2,
    untilRecoveryMs: 300_000,
  }
}

function readLines(): unknown[] {
  return readJsonLines(join(root(), "2026-09-22.jsonl"))
}

describe("createExperienceMetricLog", () => {
  it("90日を過ぎた日付のファイルだけを消す", async () => {
    const log = createExperienceMetricLog(root())
    log.append(conclusion())
    log.append(conclusion(localEpochMs("2026-09-23T09:00")))
    await log.flush()

    log.pruneExpired("2026-12-22")

    expect(readdirSync(root())).toEqual(["2026-09-23.jsonl"])
  })

  it("閉じた依頼の行の鍵は、版・日時・セッションID・種類・局面・3つの数", async () => {
    const log = createExperienceMetricLog(root())

    log.append(conclusion())
    await log.flush()

    const [record] = readLines()
    expect(keysOf(record)).toEqual([
      "v",
      "at",
      "sessionId",
      "kind",
      "moment",
      "untilConclusionMs",
      "askingMs",
      "askCount",
      "delegated",
      "phaseCount",
      "planStopped",
    ])
    expect(record).toMatchObject({
      v: EXPERIENCE_METRIC_FORMAT_VERSION,
      moment: "deliver",
    })
    expect(JSON.stringify(record)).toMatch(/"at":"2026-09-22T09:00:00[+-]\d{2}:\d{2}"/)
  })

  it("立ち直りの行の鍵は、版・日時・セッションID・種類・手数・時間", async () => {
    const log = createExperienceMetricLog(root())

    log.append(recovery())
    await log.flush()

    expect(keysOf(readLines()[0])).toEqual([
      "v",
      "at",
      "sessionId",
      "kind",
      "hands",
      "untilRecoveryMs",
    ])
  })

  it("行に出てくる文字列は、鍵の名前・時刻・セッションID・種類・局面の名前だけ", async () => {
    const log = createExperienceMetricLog(root())

    log.append(conclusion())
    log.append(recovery(T0900 + 5 * 60_000))
    await log.flush()

    const text = readFileSync(join(root(), "2026-09-22.jsonl"), "utf8")
    const strings = [...text.matchAll(/"([^"]*)"/g)].flatMap(([, value]) => value ?? [])
    const kinds = [...new Set(strings.filter((value) => !value.startsWith("2026-09-22T")))]
    expect(kinds.toSorted()).toEqual(
      [
        "v",
        "at",
        "sessionId",
        "kind",
        "moment",
        "untilConclusionMs",
        "askingMs",
        "askCount",
        "delegated",
        "phaseCount",
        "planStopped",
        "hands",
        "untilRecoveryMs",
        "claude-session-1",
        "conclusion",
        "recovery",
        "deliver",
      ].toSorted(),
    )
  })
})

describe("readRange", () => {
  it("どの種類の件も欄を全部行に書き、書いた件の形に戻して古い順に返す。見積もりの無い件は欄ごと書かない", async () => {
    const log = createExperienceMetricLog(root())
    const minute = (n: number) => T0900 + n * 60_000
    const entries: readonly ExperienceMetricEntry[] = [
      {
        ...conclusion(),
        estimate: { minMinutes: 10, maxMinutes: 25 },
        delegated: true,
        phaseCount: 4,
        planStopped: true,
      },
      conclusion(minute(1)),
      recovery(minute(2)),
      splitEntry(
        { divider: "rowTop", releasedPercent: 62, previousPercent: 55 },
        "claude-session-1",
        minute(3),
      ),
      {
        at: minute(4),
        sessionId: "claude-session-1",
        kind: "reading",
        readingSeconds: 42,
        bodyChars: 800,
        tableRate: 0.25,
        hasDiagram: true,
      },
    ]

    for (const written of entries) {
      log.append(written)
    }
    await log.flush()

    const lines = readLines()
    expect(lines).toHaveLength(entries.length)
    entries.forEach((written, index) => {
      expectEveryFieldKept(written, lines[index])
      expect(lines[index]).toMatchObject({ v: EXPERIENCE_METRIC_FORMAT_VERSION })
    })
    expect(lines[1]).not.toHaveProperty("estimate")
    expect(log.readRange(SEPTEMBER_22)).toEqual(entries)
  })

  it("古い版の行は無い欄を既定で読み、知らない仕切り・版4の閉じた依頼・知らない版・壊れた行は落とす", async () => {
    const log = createExperienceMetricLog(root())
    log.append(conclusion())
    await log.flush()
    const base = { at: "2026-09-22T10:00:00+09:00", sessionId: "claude-session-1" }
    const oldConclusion = (v: number) => ({
      ...base,
      v,
      kind: "conclusion",
      moment: "deliver",
      untilConclusionMs: 1000,
      askingMs: 0,
      askCount: 0,
    })
    const oldRecovery = (v: number) => ({
      ...base,
      v,
      kind: "recovery",
      hands: 1,
      untilRecoveryMs: 1000,
    })
    const unknownDivider = {
      ...base,
      v: 2,
      kind: "split",
      divider: "任意の文字列",
      releasedPercent: 50,
      previousPercent: 40,
    }
    const lines = [
      oldRecovery(1),
      ...[1, 2, 3, 4].map(oldConclusion),
      unknownDivider,
      oldRecovery(999),
    ].map((line) => JSON.stringify(line))
    appendFileSync(join(root(), "2026-09-22.jsonl"), `${lines.join("\n")}\n{壊れた行\n`)

    const entries = log.readRange(SEPTEMBER_22)

    expect(entries.map((entry) => entry.kind)).toEqual([
      "conclusion",
      "recovery",
      "conclusion",
      "conclusion",
      "conclusion",
    ])
    for (const entry of entries.slice(2)) {
      expect(entry).toMatchObject({ delegated: false, phaseCount: 0, planStopped: false })
      expect(entry).not.toHaveProperty("estimate")
    }
  })
})
