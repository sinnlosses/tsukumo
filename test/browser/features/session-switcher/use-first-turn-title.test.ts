import { renderHook } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { useFirstTurnTitle } from "../../../../src/browser/features/session-switcher/use-first-turn-title.ts"
import { requestEvent } from "../../../fixture/session-event.ts"
import { apply } from "../../../fixture/session-state.ts"
import { putSession } from "../../session-store.ts"

// フィクスチャはすべて手で書いた架空の依頼（実物の会話は使わない）。
function firstTurnTitleAfter(texts: readonly string[]): string | undefined {
  putSession(apply(...texts.map((text) => requestEvent(text))))
  return renderHook(() => useFirstTurnTitle()).result.current
}

function laterRequests(): readonly string[] {
  return Array.from({ length: 20 }, (_, index) => `架空の依頼${String(index + 2)}`)
}

describe("useFirstTurnTitle", () => {
  it("21件続けても、1件目の依頼を題にする", () => {
    expect(firstTurnTitleAfter(["架空の依頼1", ...laterRequests()])).toBe("架空の依頼1")
  })

  it("1件目がコマンドだけなら、途中の依頼に替わらずコマンドのまま", () => {
    expect(firstTurnTitleAfter(["/架空", ...laterRequests()])).toBe("/架空")
  })

  it("1件目の文から題が作れなければ、後の依頼へは下りない", () => {
    expect(firstTurnTitleAfter(["", "架空の依頼"])).toBeUndefined()
  })
})
