import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { useTurnSelection } from "../../../src/browser/stores/turn-selection.ts"
import type { SessionRecord } from "../../../src/shared/session/session-record.ts"
import { INITIAL_SESSION_STATE } from "../../../src/shared/session/session-state.ts"
import { detailRecord, requestRecord } from "../../fixture/session-record.ts"
import { putState, putSession } from "../session-store.ts"

type TurnSelectionValue = ReturnType<typeof useTurnSelection>

afterEach(() => {
  cleanup()
  window.location.hash = ""
})

/** 架空の依頼とレポートを `count` ターンぶん（通し番号は 0 から）。 */
function turns(count: number): readonly SessionRecord[] {
  return Array.from({ length: count }, (_, turnId): SessionRecord[] => [
    requestRecord({ turnId, text: `架空の依頼${String(turnId)}` }),
    detailRecord(`架空のレポート${String(turnId)}`),
  ]).flat()
}

function renderSelection(records: readonly SessionRecord[]): () => TurnSelectionValue {
  putSession({ ...INITIAL_SESSION_STATE, records })
  const { result } = renderHook(() => useTurnSelection())
  return () => result.current
}

/** happy-dom は `hashchange` を次のタスクで出すので、ここで流して読み直させる。 */
function flushHashChange(): void {
  act(() => {
    window.dispatchEvent(new Event("hashchange"))
  })
}

describe("useTurnSelection", () => {
  it("hash に turn が無ければ今回を見る", () => {
    const current = renderSelection(turns(3))

    expect(current().activeTurnId).toBe(2)
    expect(current().newestTurnId).toBe(2)
  })

  it("hash の turn が指すターンを見る（リロードしても同じターンに戻る）", () => {
    window.location.hash = "#?turn=1"

    const current = renderSelection(turns(3))

    expect(current().activeTurnId).toBe(1)
  })

  it("hash が変わると読み直す（ブラウザの「戻る」）", () => {
    window.location.hash = "#?turn=0"
    const current = renderSelection(turns(3))

    window.location.hash = "#?turn=1"
    flushHashChange()

    expect(current().activeTurnId).toBe(1)
  })

  it("hash が指すターンが一覧に無ければ今回を見る", () => {
    window.location.hash = "#?turn=42"

    const current = renderSelection(turns(3))

    expect(current().activeTurnId).toBe(2)
  })

  it("留めたターンは新しいターンが来ても動かず、追従中なら新しいターンへ移る", () => {
    const current = renderSelection(turns(3))
    act(() => {
      putState({ ...INITIAL_SESSION_STATE, records: turns(4) })
    })
    expect(current().activeTurnId).toBe(3)

    window.location.hash = "#?turn=1"
    flushHashChange()
    act(() => {
      putState({ ...INITIAL_SESSION_STATE, records: turns(5) })
    })
    expect(current().activeTurnId).toBe(1)
  })
})
