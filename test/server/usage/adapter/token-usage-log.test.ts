import {
  appendFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { createTokenUsageLog } from "../../../../src/server/usage/adapter/token-usage-log.ts"
import {
  createOpenTaskReader,
  type OpenTaskReader,
  type TwClaimsRunner,
} from "../../../../src/server/usage/adapter/tw-claim-list.ts"
import type { TokenUsageEntry } from "../../../../src/server/usage/core/token-usage.ts"
import {
  TOKEN_USAGE_FORMAT_VERSION,
  type ModelTokenUsage,
  type TurnUsageBreakdown,
} from "../../../../src/shared/usage/token-usage.ts"
import { keysOf, readJsonLines } from "../../../fixture/jsonl.ts"
import { expectEveryFieldKept } from "../../../fixture/record-field.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const MODELS: readonly ModelTokenUsage[] = [
  {
    model: "claude-opus-fictional",
    inputTokens: 1_200,
    outputTokens: 340,
    thinkingTokens: 50,
    cacheReadInputTokens: 9_000,
    cacheCreationInputTokens: 800,
    costUsd: 0.125,
  },
]

// ツールの名前と長さだけの内訳（結果の本文は入らない）。
const BREAKDOWN: TurnUsageBreakdown = {
  main: {
    steps: 3,
    tokens: {
      inputTokens: 1_100,
      outputTokens: 300,
      cacheReadInputTokens: 8_000,
      cacheCreationInputTokens: 700,
    },
    tools: [
      { name: "Bash", calls: 2, resultBytes: 4_096 },
      { name: "Read", calls: 1, resultBytes: 512 },
    ],
  },
  subagent: {
    steps: 2,
    tokens: {
      inputTokens: 100,
      outputTokens: 40,
      cacheReadInputTokens: 1_000,
      cacheCreationInputTokens: 100,
    },
    tools: [{ name: "Grep", calls: 1, resultBytes: 64 }],
  },
}

const dir = useTempDir("token-usage")

/** 書き込み先（本物の `~/.tsukumo/token-usage` の代わり）。 */
function root(): string {
  return join(dir(), "token-usage")
}

/** ある日のローカル時刻のエポックミリ秒（日をまたぐ心配をしない値）。 */
function at(hour: number, minute: number, day = 22): number {
  return Temporal.ZonedDateTime.from({
    year: 2026,
    month: 9,
    day,
    hour,
    minute,
    second: 0,
    timeZone: Temporal.Now.timeZoneId(),
  }).epochMilliseconds
}

function entry(when: number, models: readonly ModelTokenUsage[] = MODELS): TokenUsageEntry {
  return {
    at: when,
    sessionId: "claude-session-1",
    mode: "work",
    models,
    breakdown: BREAKDOWN,
    progressNudge: undefined,
    speakOnlySteps: 0,
  }
}

function readLines(fileName: string): unknown[] {
  return readJsonLines(join(root(), fileName))
}

/** 着手中のタスクが無い作業ツリー。 */
const NO_TASK: OpenTaskReader = { prefetch: () => {}, read: () => undefined }

type Claim = { readonly task: string; readonly stage: string | null }

/** 口（`tw status --claims`）が `claims` を返す代役。打った回数も数える。 */
function claimsRunner(claims: readonly Claim[]): { run: TwClaimsRunner; calls: () => number } {
  let calls = 0
  return {
    run: async () => {
      calls += 1
      return JSON.stringify({ claims: claims.map((claim) => ({ ...claim, claim: "t" })) })
    },
    calls: () => calls,
  }
}

/** 口の Promise が片付くまで待つ。 */
function settled(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve))
}

/** 先読みを起こして、片付くまで待つ。 */
async function prefetched(
  log: { prefetchOpenTask: (now: number) => void },
  now: number,
): Promise<void> {
  log.prefetchOpenTask(now)
  await settled()
}

describe("createTokenUsageLog", () => {
  it("日付ごとのファイルに1行ずつ追記する", async () => {
    const log = createTokenUsageLog(NO_TASK, root())

    log.append(entry(at(10, 30)))
    log.append(entry(at(10, 31)))
    log.append(entry(at(1, 5, 23)))
    await log.flush()

    expect(readdirSync(root()).toSorted()).toEqual(["2026-09-22.jsonl", "2026-09-23.jsonl"])
    expect(readLines("2026-09-22.jsonl").length).toBe(2)
    expect(readLines("2026-09-23.jsonl").length).toBe(1)
  })

  it("1行の鍵は版・日時・セッションID・モード・モデルごとの数・内訳で、日時は ISO 8601（オフセット付き）", async () => {
    const log = createTokenUsageLog(NO_TASK, root())

    log.append(entry(at(10, 30)))
    await log.flush()

    const [record] = readLines("2026-09-22.jsonl")
    expect(keysOf(record)).toEqual([
      "v",
      "at",
      "sessionId",
      "mode",
      "speakOnlySteps",
      "models",
      "breakdown",
    ])
    expect(record).toMatchObject({
      v: 4,
      sessionId: "claude-session-1",
      mode: "work",
      models: MODELS,
      breakdown: BREAKDOWN,
    })
    // オフセットはそのマシンのローカル時刻で決まるので、頭と形だけを見る。
    expect(JSON.stringify(record)).toMatch(/"at":"2026-09-22T10:30:00[+-]\d{2}:\d{2}"/)
  })

  it("進みの差し込みの印は、持つ行にだけ書かれ、読み戻せる", async () => {
    const log = createTokenUsageLog(NO_TASK, root())

    log.append({ ...entry(at(10, 30)), progressNudge: "spoke" })
    log.append(entry(at(10, 31)))
    await log.flush()

    const [marked, plain] = readLines("2026-09-22.jsonl")
    expect(marked).toMatchObject({ progressNudge: "spoke" })
    expect(keysOf(plain)).not.toContain("progressNudge")
    const read = log.readRange({ startDate: "2026-09-22", endDate: "2026-09-22" })
    expect(read.map((record) => record.progressNudge)).toEqual(["spoke", undefined])
  })

  it("渡された件の欄は、入れ子の中まで全部行に残る", async () => {
    const log = createTokenUsageLog(NO_TASK, root())
    const written: TokenUsageEntry = { ...entry(at(10, 30)), progressNudge: "silent" }

    log.append(written)
    await log.flush()

    const lines = readLines("2026-09-22.jsonl")
    expect(lines).toHaveLength(1)
    expectEveryFieldKept(written, lines[0])
  })

  // 文字列で入るのは時刻・セッションID・モード・鍵の名前・モデルの名前だけ
  // （docs/coding-standards.md「会話内容の扱い」）。会話の文面が混ざる余地が無いことを、
  // 行に出てくる文字列を数え上げて固定する。
  it("行に出てくる文字列は、鍵の名前とモデル・ツールの名前・セッションID・モード・時刻だけ", async () => {
    const log = createTokenUsageLog(NO_TASK, root())

    log.append(entry(at(10, 30)))
    await log.flush()

    const [line] = readFileSync(join(root(), "2026-09-22.jsonl"), "utf8").trimEnd().split("\n")
    const strings = [...(line ?? "").matchAll(/"([^"]*)"/g)].flatMap(([, value]) => value ?? [])
    expect(strings.filter((value) => value.startsWith("2026-09-22T")).length).toBe(1)
    // 同じ鍵の名前が内訳の持ち場ごとに繰り返す（`inputTokens` は合計と2つの持ち場に出る）ので、
    // 種類を数え上げる。見たいのは「知らない文字列が1つも無い」こと。
    const kinds = [...new Set(strings.filter((value) => !value.startsWith("2026-09-22T")))]
    expect(kinds.toSorted()).toEqual(
      [
        "Bash",
        "Grep",
        "Read",
        "at",
        "breakdown",
        "cacheCreationInputTokens",
        "cacheReadInputTokens",
        "calls",
        "claude-opus-fictional",
        "claude-session-1",
        "costUsd",
        "inputTokens",
        "main",
        "mode",
        "model",
        "models",
        "name",
        "outputTokens",
        "resultBytes",
        "sessionId",
        "speakOnlySteps",
        "steps",
        "subagent",
        "thinkingTokens",
        "tokens",
        "tools",
        "v",
        "work",
      ].toSorted(),
    )
  })
})

describe("着手中のタスクとの結び付き", () => {
  it("口が着手中のタスクを返せば、行にタスクIDと段が入る", async () => {
    const log = createTokenUsageLog(
      createOpenTaskReader(claimsRunner([{ task: "job-7", stage: "accept" }]).run),
      root(),
    )

    await prefetched(log, at(10, 30))
    log.append(entry(at(10, 30)))
    await log.flush()

    const [record] = readLines("2026-09-22.jsonl")
    expect(record).toMatchObject({ v: 4, taskId: "job-7", stage: "accept" })
    expect(keysOf(record)).toEqual([
      "v",
      "at",
      "sessionId",
      "mode",
      "taskId",
      "stage",
      "speakOnlySteps",
      "models",
      "breakdown",
    ])
  })

  it("段が null なら、タスクIDだけが入る", async () => {
    const log = createTokenUsageLog(
      createOpenTaskReader(claimsRunner([{ task: "job-7", stage: null }]).run),
      root(),
    )

    await prefetched(log, at(10, 30))
    log.append(entry(at(10, 30)))
    await log.flush()

    const [record] = readLines("2026-09-22.jsonl")
    expect(record).toMatchObject({ taskId: "job-7" })
    expect(keysOf(record)).not.toContain("stage")
  })

  it("着手中のタスクが無ければ、どちらの欄も入らない", async () => {
    const log = createTokenUsageLog(createOpenTaskReader(claimsRunner([]).run), root())

    await prefetched(log, at(10, 30))
    log.append(entry(at(10, 30)))
    await log.flush()

    const [record] = readLines("2026-09-22.jsonl")
    expect(keysOf(record)).not.toContain("taskId")
    expect(keysOf(record)).not.toContain("stage")
  })

  it("着手中が2件あるときは、どのタスクか決められないので入れない", async () => {
    const log = createTokenUsageLog(
      createOpenTaskReader(
        claimsRunner([
          { task: "job-7", stage: "delegate" },
          { task: "job-8", stage: "ship" },
        ]).run,
      ),
      root(),
    )

    await prefetched(log, at(10, 30))
    log.append(entry(at(10, 30)))
    await log.flush()

    expect(keysOf(readLines("2026-09-22.jsonl")[0])).not.toContain("taskId")
  })

  it("口が打てない・JSON が読めないときは、どちらの欄も入らない", async () => {
    const broken = createTokenUsageLog(
      createOpenTaskReader(async () => "not json"),
      root(),
    )
    const unavailable = createTokenUsageLog(
      createOpenTaskReader(async () => undefined),
      root(),
    )

    await prefetched(broken, at(10, 30))
    broken.append(entry(at(10, 30)))
    await broken.flush()
    await prefetched(unavailable, at(10, 31))
    unavailable.append(entry(at(10, 31)))
    await unavailable.flush()

    for (const record of readLines("2026-09-22.jsonl")) {
      expect(keysOf(record)).not.toContain("taskId")
      expect(keysOf(record)).not.toContain("stage")
    }
  })

  it("先読み前の append は口を打たず、タスクIDも段も付けずに書く", async () => {
    const runner = claimsRunner([{ task: "job-7", stage: "delegate" }])
    const log = createTokenUsageLog(createOpenTaskReader(runner.run), root())

    log.append(entry(at(10, 30)))
    await log.flush()

    expect(runner.calls()).toBe(0)
    expect(keysOf(readLines("2026-09-22.jsonl")[0])).not.toContain("taskId")
  })

  it("append は口を打たない（先読みが済んだあとでも）", async () => {
    const runner = claimsRunner([{ task: "job-7", stage: "delegate" }])
    const log = createTokenUsageLog(createOpenTaskReader(runner.run), root())

    await prefetched(log, at(10, 30))
    log.append(entry(at(10, 30)))
    log.append(entry(at(10, 30) + 1_000))

    expect(runner.calls()).toBe(1)
  })

  it("読みが走っている間の先読みは重ねない", () => {
    const runner = claimsRunner([{ task: "job-7", stage: "delegate" }])
    const log = createTokenUsageLog(createOpenTaskReader(runner.run), root())

    log.prefetchOpenTask(at(10, 30))
    log.prefetchOpenTask(at(10, 30))

    expect(runner.calls()).toBe(1)
  })

  it("一度も先読みしていない read は何も返さない", () => {
    const reader = createOpenTaskReader(claimsRunner([{ task: "job-7", stage: "delegate" }]).run)

    expect(reader.read()).toBeUndefined()
  })

  it("10秒を過ぎても read は最後に読んだ値を返し、過ぎたあとの先読みは打ち直す", async () => {
    const runner = claimsRunner([{ task: "job-7", stage: "delegate" }])
    const reader = createOpenTaskReader(runner.run)

    reader.prefetch(at(10, 30))
    await settled()
    expect(reader.read()?.taskId).toBe("job-7")

    reader.prefetch(at(10, 30) + 9_000)
    await settled()
    expect(runner.calls()).toBe(1)

    reader.prefetch(at(10, 30) + 10_000)
    await settled()
    expect(runner.calls()).toBe(2)
  })

  it("ターンを開く呼び出しは重ねず、走行中なら終わったあとに1回だけ読み直す", async () => {
    const runner = claimsRunner([{ task: "job-7", stage: "delegate" }])
    const reader = createOpenTaskReader(runner.run)

    reader.prefetch(at(10, 30), "turn-open")
    reader.prefetch(at(10, 30) + 1, "turn-open")
    reader.prefetch(at(10, 30) + 2, "turn-open")
    expect(runner.calls()).toBe(1)
    await settled()
    expect(runner.calls()).toBe(2)
    await settled()
    expect(runner.calls()).toBe(2)

    reader.prefetch(at(10, 30) + 3, "turn-open")
    await settled()
    expect(runner.calls()).toBe(3)
  })

  it("途中の呼び出しは10秒以内なら起動せず、超えたら1回起動する", async () => {
    const runner = claimsRunner([])
    const reader = createOpenTaskReader(runner.run)

    reader.prefetch(at(10, 30), "turn-open")
    await settled()
    reader.prefetch(at(10, 30) + 9_000, "midway")
    await settled()
    expect(runner.calls()).toBe(1)
    reader.prefetch(at(10, 30) + 10_000, "midway")
    await settled()
    expect(runner.calls()).toBe(2)
  })

  it("起点より前の控えは結ばず、起点以降に着手ありと読めれば結ぶ", async () => {
    let claims: readonly Claim[] = [{ task: "job-7", stage: "plan" }]
    const reader = createOpenTaskReader(async () =>
      JSON.stringify({ claims: claims.map((claim) => ({ ...claim, claim: "t" })) }),
    )

    reader.prefetch(at(10, 30), "turn-open")
    await settled()
    // 次のターン: 起点は後で、その後は着手なししか読めていない
    claims = []
    expect(reader.read(at(10, 31))).toBeUndefined()
    reader.prefetch(at(10, 31), "turn-open")
    await settled()
    expect(reader.read(at(10, 31))).toBeUndefined()

    // 途中で着手が見えたら結ぶ。そのあと外れても、同じターンの行には結ぶ
    claims = [{ task: "job-8", stage: null }]
    reader.prefetch(at(10, 31) + 20_000, "midway")
    await settled()
    claims = []
    reader.prefetch(at(10, 31) + 40_000, "midway")
    await settled()
    expect(reader.read(at(10, 31))).toEqual({ taskId: "job-8", stage: undefined })
  })

  it("失敗も控える", async () => {
    let calls = 0
    const reader = createOpenTaskReader(async () => {
      calls += 1
      return undefined
    })

    reader.prefetch(at(10, 30))
    await settled()
    reader.prefetch(at(10, 30) + 1_000)
    await settled()

    expect(calls).toBe(1)
  })

  it("口が拒否しても例外は漏れず、着手していない扱いになる", async () => {
    const reader = createOpenTaskReader(() => Promise.reject(new Error("boom")))

    reader.prefetch(at(10, 30))
    await settled()

    expect(reader.read()).toBeUndefined()
  })
})

describe("readRange", () => {
  it("日またぎの境界: 期間に入る日のファイルだけを読む", async () => {
    const log = createTokenUsageLog(NO_TASK, root())
    log.append(entry(at(23, 59, 21)))
    log.append(entry(at(0, 0, 22)))
    log.append(entry(at(0, 0, 23)))
    await log.flush()

    const records = log.readRange({ startDate: "2026-09-22", endDate: "2026-09-22" })

    expect(records.length).toBe(1)
    expect(records[0]?.at.slice(0, 10)).toBe("2026-09-22")
  })

  // 中身だけを差し替えて mtime と size を戻す。開き直せば差し替えた中身が見え、開かなければ前の中身のまま。
  it("2回目の読みで (mtime, size) が同じファイルは開かず、変わったファイルは読み直す", async () => {
    const log = createTokenUsageLog(NO_TASK, root())
    log.append(entry(at(9, 0, 21)))
    log.append(entry(at(9, 0, 22)))
    await log.flush()
    const period = { startDate: "2026-09-21", endDate: "2026-09-22" }
    const unchangedPath = join(root(), "2026-09-21.jsonl")
    // 秒に丸めた時刻にしておくと、書き戻した mtime が桁落ちで食い違わない。
    const fixedSeconds = 1_790_000_000
    utimesSync(unchangedPath, fixedSeconds, fixedSeconds)
    expect(log.readRange(period).length).toBe(2)

    const before = statSync(unchangedPath)
    const replaced = readFileSync(unchangedPath, "utf8").replace('"work"', '"chat"')
    writeFileSync(unchangedPath, replaced)
    utimesSync(unchangedPath, fixedSeconds, fixedSeconds)
    expect(statSync(unchangedPath).size).toBe(before.size)

    expect(log.readRange(period).map((record) => record.mode)).toEqual(["work", "work"])

    log.append(entry(at(9, 1, 22)))
    await log.flush()
    expect(log.readRange(period).length).toBe(3)
  })

  // 版1・壊れた行は読まずに落とす（版1を残す価値が無いという判断。
  // まだ開発中で「内訳を空として読む」ことはしない）。1行ずつ検証するので、他の正しい行は
  // 生き残る。版2（`taskId`・`stage` の欄が無い）は読める。
  it("壊れた行や版1の行が混じっても落として続け、版2の行は欄なしで読める", () => {
    const validLine = JSON.stringify({
      v: TOKEN_USAGE_FORMAT_VERSION,
      at: "2026-09-22T09:00:00+09:00",
      sessionId: "claude-session-1",
      mode: "work",
      models: MODELS,
      breakdown: BREAKDOWN,
    })
    const oldVersionLine = JSON.stringify({
      v: 1,
      at: "2026-09-22T09:01:00+09:00",
      sessionId: "claude-session-1",
      mode: "work",
      models: MODELS,
      breakdown: BREAKDOWN,
    })
    const missingKeyLine = JSON.stringify({
      v: TOKEN_USAGE_FORMAT_VERSION,
      at: "2026-09-22T09:02:00+09:00",
    })
    const version2Line = JSON.stringify({
      v: 2,
      at: "2026-09-22T09:03:00+09:00",
      sessionId: "claude-session-1",
      mode: "work",
      models: MODELS,
      breakdown: BREAKDOWN,
    })
    const version3Line = JSON.stringify({
      v: 3,
      at: "2026-09-22T09:04:00+09:00",
      sessionId: "claude-session-1",
      mode: "work",
      taskId: "job-7",
      stage: "accept",
      models: MODELS,
      breakdown: BREAKDOWN,
    })
    mkdirSync(root(), { recursive: true })
    appendFileSync(
      join(root(), "2026-09-22.jsonl"),
      `${validLine}\n${oldVersionLine}\nこれはJSONではない\n${missingKeyLine}\n${version2Line}\n${version3Line}\n\n`,
    )
    const log = createTokenUsageLog(NO_TASK, root())

    const records = log.readRange({ startDate: "2026-09-22", endDate: "2026-09-22" })

    expect(records.map((record) => record.at)).toEqual([
      "2026-09-22T09:00:00+09:00",
      "2026-09-22T09:03:00+09:00",
      "2026-09-22T09:04:00+09:00",
    ])
    expect(records[1]).toMatchObject({ v: 2, taskId: undefined, stage: undefined })
    expect(records[2]).toMatchObject({ v: 3, taskId: "job-7", stage: "accept" })
  })
})
