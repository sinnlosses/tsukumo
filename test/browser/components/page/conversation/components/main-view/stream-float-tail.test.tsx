import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type { TailReturn } from "../../../../../../../src/browser/components/page/conversation/components/main-view/domain/tail-return.ts"
import { StreamFloat } from "../../../../../../../src/browser/components/page/conversation/components/main-view/stream-float.tsx"
import { useTurnTravel } from "../../../../../../../src/browser/components/page/conversation/stores/turn-travel.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../../src/shared/session/session-state.ts"
import { putSession } from "../../../../../session-store.ts"

function renderFloat(tail: TailReturn): void {
  putSession(INITIAL_SESSION_STATE)
  render(<StreamFloat tail={tail} />)
}

describe("StreamFloat の矢印の口", () => {
  it.each<[string, TailReturn]>([
    ["末尾へ（新しい行 3件）", { kind: "away", unseen: 3 }],
    ["末尾へ", { kind: "away", unseen: 0 }],
    ["最新へ", { kind: "newest" }],
  ])("「%s」を押すと、最新へ移る要求になる", (name, tail) => {
    renderFloat(tail)

    fireEvent.click(screen.getByRole("button", { name }))

    expect(useTurnTravel.getState().travel).toEqual({ kind: "newest" })
  })

  it("末尾にいるあいだは口を出さない", () => {
    renderFloat({ kind: "none" })

    expect(screen.queryByRole("button")).toBeNull()
  })
})
