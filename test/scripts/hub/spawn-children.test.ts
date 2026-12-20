// 準備（作業ツリーを作る・依存を入れる）を済ませてから子を起こす持ち主の、準備のあいだの子の今・ログ・止め方を見る。
// どのテストも準備を ready で終わらせる前に行を消すので、子のプロセスは起こさない。

import { existsSync, readFileSync, statSync } from "node:fs"

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import type {
  HubChildState,
  PreparationOutcome,
  PreparationReport,
} from "../../../scripts/hub/room-slot.ts"
import { createHubChildren } from "../../../scripts/hub/spawn-children.ts"
import { useTempDir } from "../../fixture/temp-dir.ts"

const PLACE = { cwd: "/架空/作業場/repo-3", repositoryCwd: "/架空/作業場/repo" }

const home = useTempDir("spawn-children")

beforeEach(() => {
  vi.stubEnv("TSUKUMO_HOME", home())
})

afterEach(() => {
  vi.unstubAllEnvs()
})

/** 準備に渡された手綱と、準備の決着を外から付ける口。 */
function heldPreparation(): {
  readonly prepare: (report: PreparationReport) => Promise<PreparationOutcome>
  readonly report: Promise<PreparationReport>
  readonly finish: (outcome: PreparationOutcome) => void
} {
  const report = Promise.withResolvers<PreparationReport>()
  const outcome = Promise.withResolvers<PreparationOutcome>()
  return {
    prepare: (given) => {
      report.resolve(given)
      return outcome.promise
    },
    report: report.promise,
    finish: outcome.resolve,
  }
}

function logPathOf(states: readonly HubChildState[]): string {
  const [state] = states
  return state !== undefined && "logPath" in state ? state.logPath : ""
}

describe("startPrepared", () => {
  test("準備のあいだは段 worktree の準備中で、準備が段を進めると段 setup になる", async () => {
    const children = createHubChildren()
    const preparation = heldPreparation()

    const result = children.startPrepared(PLACE, preparation.prepare)

    expect(result).toEqual({ kind: "started", index: 1 })
    expect(children.states()).toEqual([
      {
        kind: "preparing",
        index: 1,
        cwd: PLACE.cwd,
        logPath: expect.stringMatching(/\/1\.log$/u),
        step: "worktree",
        repositoryCwd: PLACE.repositoryCwd,
      },
    ])
    ;(await preparation.report).step("setup")
    expect(children.states()).toMatchObject([{ kind: "preparing", step: "setup" }])

    preparation.finish({ kind: "failed", reason: "setup", message: "架空の理由" })
    await children.stop()
  })

  test("準備が失敗を返すと子を起こさずに失敗の行になり、準備の出力が利用者だけが読めるログに残る", async () => {
    const children = createHubChildren()

    children.startPrepared(PLACE, (report) => {
      report.log("$ git fetch origin\n")
      report.log("fatal: 架空の理由\n")
      return Promise.resolve({ kind: "failed", reason: "worktree", message: "fatal: 架空の理由" })
    })

    await vi.waitFor(() => {
      expect(children.states()).toEqual([
        {
          kind: "failed",
          index: 1,
          cwd: PLACE.cwd,
          logPath: expect.stringMatching(/\/1\.log$/u),
          reason: "worktree",
          message: "fatal: 架空の理由",
          repositoryCwd: PLACE.repositoryCwd,
        },
      ])
    })
    const logPath = logPathOf(children.states())
    expect(readFileSync(logPath, "utf8")).toBe("$ git fetch origin\nfatal: 架空の理由\n")
    expect(statSync(logPath).mode & 0o777).toBe(0o600)
    await children.stop()
  })

  test("準備中に止めると準備の合図が止まって行が消え、そのあと準備が済んでも子を起こさない", async () => {
    const children = createHubChildren()
    const preparation = heldPreparation()
    children.startPrepared(PLACE, preparation.prepare)
    const report = await preparation.report
    const logPath = logPathOf(children.states())

    const stopping = children.stopChild(1)

    expect(report.signal.aborted).toBe(true)
    expect(children.states()).toEqual([])
    preparation.finish({ kind: "ready" })
    await expect(stopping).resolves.toBe("dismissed")
    expect(children.states()).toEqual([])
    expect(existsSync(logPath)).toBe(false)
    await children.stop()
  })

  test("ハブを止めたあとは準備を始めない", async () => {
    const children = createHubChildren()
    await children.stop()
    const prepare = vi.fn<(report: PreparationReport) => Promise<PreparationOutcome>>()

    expect(children.startPrepared(PLACE, prepare)).toEqual({ kind: "hub-stopping" })
    expect(prepare).not.toHaveBeenCalled()
  })
})
