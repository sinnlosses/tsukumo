import { fireEvent, render, screen } from "@testing-library/react"
import type { ReactElement } from "react"
import { describe, expect, it, vi } from "vitest"

import { SessionSwitcherDetail } from "../../../../src/browser/features/session-switcher/session-switcher-detail.tsx"
import type { SessionSwitcherRow } from "../../../../src/browser/features/session-switcher/session-switcher-row.ts"
import type { SessionDigestView } from "../../../../src/browser/features/session-switcher/use-session-digest.ts"
import type { SessionRowActions } from "../../../../src/browser/features/session-switcher/use-session-row-action.ts"
import type { SessionId } from "../../../../src/shared/session/session-id.ts"
import { sessionSwitcherRow } from "../../session-switcher-row.ts"

const NO_SUMMARY = "要約はまだ無い（このセッションの report に要約が書かれていない）"
const LOADING = "読み込み中…"
const UNAVAILABLE = "このセッションの記録は読めなかった"
const CURRENT_REASON = "いま開いている"
const BLOCKED_REASON = "作業が終わると切り替えられる"

const NO_ACTIONS: SessionRowActions = {
  setPinned: () => {},
  pinRefusalTitle: () => undefined,
  rename: () => {},
  renameRefusalTitle: () => undefined,
}

const FULL_DIGEST: SessionDigestView = {
  kind: "known",
  requestCount: 3,
  summary: "架空の要約。",
  remaining: "架空の残り。",
  lastLine: "架空の締め",
}

function Detail(props: {
  readonly row?: Partial<SessionSwitcherRow>
  readonly digest?: SessionDigestView
  readonly blocked?: boolean
  readonly onSwitch?: (sessionId: SessionId) => void
}): ReactElement {
  return (
    <SessionSwitcherDetail
      row={sessionSwitcherRow("7b000000-0000", { heading: "架空の昨日の作業", ...props.row })}
      digest={props.digest ?? FULL_DIGEST}
      face={<img src="face.png" alt="架空の名前" />}
      actions={NO_ACTIONS}
      blocked={props.blocked ?? false}
      onSwitch={props.onSwitch ?? (() => {})}
    />
  )
}

function switchButton(): HTMLElement {
  return screen.getByRole("button", { name: "7B に切り替える" })
}

describe("SessionSwitcherDetail", () => {
  it("題・1行・要約・残り・最後のセリフの順に並ぶ", () => {
    render(<Detail row={{ taskIds: ["T-9", "T-7"] }} />)

    expect(screen.getByRole("region", { name: "セッション 7B" }).textContent).toMatch(
      /^架空の昨日の作業.*7B9\/26 09:00 – 10:00依頼 3T-9T-7fictional-tree架空の要約。残り：架空の残り。「架空の締め」$/u,
    )
    expect(screen.getByRole("img", { name: "架空の名前" })).toBeDefined()
  })

  it("読み込み中と読めなかったときは、その旨と、行から分かる値だけを出す", () => {
    const { rerender } = render(<Detail digest={{ kind: "loading" }} />)
    expect(screen.queryByText(LOADING)).not.toBeNull()
    expect(screen.queryByText("架空の昨日の作業")).not.toBeNull()
    expect(screen.queryByText(/^依頼/u)).toBeNull()

    rerender(<Detail digest={{ kind: "unavailable" }} />)
    expect(screen.queryByText(UNAVAILABLE)).not.toBeNull()
  })

  it("要約が無いときは理由を出し、残りと最後のセリフは有るものだけを出す", () => {
    render(<Detail digest={{ kind: "known", requestCount: 1 }} />)

    expect(screen.queryByText(NO_SUMMARY)).not.toBeNull()
    expect(screen.queryByText(/^残り/u)).toBeNull()
    expect(screen.queryByRole("img")).toBeNull()
  })

  it("切り替えるボタンは、そのセッションの ID を渡す", () => {
    const onSwitch = vi.fn<(sessionId: SessionId) => void>()
    render(<Detail onSwitch={onSwitch} />)

    fireEvent.click(switchButton())

    expect(onSwitch).toHaveBeenCalledWith("7b000000-0000")
  })

  it("いまの行には切り替えるボタンを出さず、理由を出す", () => {
    render(<Detail row={{ current: true }} />)

    expect(screen.queryByRole("button", { name: /切り替える/u })).toBeNull()
    expect(screen.queryByText(CURRENT_REASON)).not.toBeNull()
  })

  it("blocked のあいだは切り替えるボタンだけが押せず、理由を出す。要約は読める", () => {
    render(<Detail blocked />)

    expect(switchButton().getAttribute("aria-disabled")).toBe("true")
    expect(
      screen.getByRole("button", { name: "題を付け直す" }).getAttribute("aria-disabled"),
    ).not.toBe("true")
    expect(screen.queryByText(BLOCKED_REASON)).not.toBeNull()
    expect(screen.queryByText("架空の要約。")).not.toBeNull()
  })
})
