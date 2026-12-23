/* oxlint-disable unicorn/no-null -- `ChildProcess.exitCode` は走っている子を `null` で表す */
import { describe, expect, test } from "vitest"

import {
  createStopControl,
  lockTimedOutResult,
} from "../../../../scripts/dev/lib/check-stage-control.ts"

/** `kill` に渡された引数を記録する子の代役。 */
function fakeChild(exitCode: number | null) {
  const signals: unknown[] = []
  return {
    signals,
    exitCode,
    kill: (signal?: NodeJS.Signals | number): boolean => {
      signals.push(signal)
      return true
    },
  }
}

describe("createStopControl", () => {
  test("取り付けたあとの stop は、走っている子に SIGTERM を送る", () => {
    const control = createStopControl()
    const child = fakeChild(null)
    control.attach(child)

    expect(child.signals).toEqual([])
    control.stop()
    expect(child.signals).toEqual(["SIGTERM"])
  })

  test("stop が先なら、取り付けた時点で SIGTERM を送る", () => {
    const control = createStopControl()
    const child = fakeChild(null)
    control.stop()
    control.attach(child)

    expect(child.signals).toEqual(["SIGTERM"])
  })

  test("終わった子には stop が送らない", () => {
    const control = createStopControl()
    const child = fakeChild(0)
    control.attach(child)
    control.stop()

    expect(child.signals).toEqual([])
  })

  test("isStopRequested は止める依頼の有無を返す", () => {
    const control = createStopControl()

    expect(control.isStopRequested()).toBe(false)
    control.stop()
    expect(control.isStopRequested()).toBe(true)
  })
})

describe("lockTimedOutResult", () => {
  test("止めたのではない失敗として、錠の時間切れの知らせを出力に持つ", () => {
    const stage = { name: "typecheck", args: [], heavy: false, loadsTypeProgram: true }

    expect(lockTimedOutResult(stage, "錠を取れなかった")).toMatchObject({
      name: "typecheck",
      status: 1,
      lockTimedOut: true,
      stopped: false,
      output: "錠を取れなかった\n",
    })
  })
})
