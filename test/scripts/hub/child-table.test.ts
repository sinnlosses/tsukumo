// 子の表の版の数え方と、止めた起動中の子の決着。プロセスは起こさない。

import { describe, expect, test, vi } from "vitest"

import type { ChildProcessHandle } from "../../../scripts/hub/child-process.ts"
import { type ChildEntry, createChildTable } from "../../../scripts/hub/child-table.ts"
import type { ChildStart } from "../../../scripts/hub/hub-launch.ts"
import type { HubChildState } from "../../../scripts/hub/room-slot.ts"

const PLACE = { index: 1, cwd: "/架空/作業場", logPath: "/架空/hub-log/1.log" }

const PROCESS = {
  pid: 4321,
  startedAt: 0,
  hasExited: () => false,
  terminate: () => Promise.resolve(),
  kill: () => {},
} satisfies ChildProcessHandle

function tableWith(state: HubChildState) {
  const table = createChildTable()
  const settle = vi.fn<ChildEntry["settle"]>()
  table.add({
    index: PLACE.index,
    state,
    process: PROCESS,
    settle,
    settled: Promise.withResolvers<ChildStart>().promise,
  })
  return { table, settle }
}

describe("版の数", () => {
  const running: HubChildState = { kind: "running", child: { ...PLACE, pid: PROCESS.pid } }

  test("今の変わらない出来事では上がらない", () => {
    const { table } = tableWith(running)
    const before = table.revision()

    table.apply(PLACE.index, { kind: "located" })

    expect(table.revision()).toBe(before)
  })

  test("今の変わる出来事では1つだけ上がる", () => {
    const { table } = tableWith(running)
    const before = table.revision()

    table.apply(PLACE.index, { kind: "stop" })

    expect(table.revision()).toBe(before + 1)
    expect(table.states().map(({ kind }) => kind)).toEqual(["stopping"])
  })
})

describe("止める出来事", () => {
  test("起動中の子は、起こせなかった `exited` で決着する", () => {
    const { table, settle } = tableWith({ kind: "starting", ...PLACE, pid: PROCESS.pid })

    table.apply(PLACE.index, { kind: "stop" })

    expect(settle).toHaveBeenCalledExactlyOnceWith({
      kind: "failed",
      child: PLACE,
      reason: "exited",
    })
  })

  test("失敗の行は消える", () => {
    const { table } = tableWith({ kind: "failed", ...PLACE, reason: "exited" })

    table.apply(PLACE.index, { kind: "stop" })

    expect(table.states()).toEqual([])
  })
})
