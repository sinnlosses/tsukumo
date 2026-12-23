// ハブの子の表。子の今（`HubChildState`）と版の数を持ち、子の今を `nextChildState` だけで変える。

import type { ChildProcessHandle } from "./child-process.ts"
import type { ChildStart } from "./hub-launch.ts"
import {
  childPlaceOf,
  type HubChildEvent,
  type HubChildState,
  nextChildState,
} from "./room-slot.ts"

export type ChildEntry = {
  readonly index: number
  readonly state: HubChildState
  readonly process: ChildProcessHandle
  readonly settle: (start: ChildStart) => void
  readonly settled: Promise<ChildStart>
}

type ChildTable = {
  readonly find: (index: number) => ChildEntry | undefined
  /** `handle` は、今が変わったときだけ同じ置き換えで子の process を差し替える。 */
  readonly apply: (index: number, event: HubChildEvent, handle?: ChildProcessHandle) => void
  readonly add: (created: ChildEntry) => void
  /** 今の行の並び。返した並びは、あとの `apply`・`add` で書き変わらない。 */
  readonly entries: () => readonly ChildEntry[]
  readonly states: () => readonly HubChildState[]
  /** 子の今が変わるたびに1つ上がる。 */
  readonly revision: () => number
}

export function createChildTable(): ChildTable {
  let entries: readonly ChildEntry[] = []
  let revision = 0

  function find(index: number): ChildEntry | undefined {
    return entries.find((candidate) => candidate.index === index)
  }

  function apply(index: number, event: HubChildEvent, handle?: ChildProcessHandle): void {
    const current = find(index)
    const next = current === undefined ? undefined : nextChildState(current.state, event)
    if (current === undefined || next === current.state) {
      return
    }
    entries =
      next === undefined
        ? entries.filter((candidate) => candidate !== current)
        : entries.map((candidate) =>
            candidate === current
              ? { ...current, state: next, ...(handle === undefined ? {} : { process: handle }) }
              : candidate,
          )
    revision += 1
    if (current.state.kind === "starting" && event.kind === "stop") {
      current.settle({ kind: "failed", child: childPlaceOf(current.state), reason: "exited" })
    }
  }

  return {
    find,
    apply,
    add: (created) => {
      entries = [...entries, created]
      revision += 1
    },
    entries: () => entries,
    states: () => entries.map((candidate) => candidate.state),
    revision: () => revision,
  }
}
