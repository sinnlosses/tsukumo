import { cleanup, fireEvent, render, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { ScreenNav } from "../../../../../src/browser/components/frame/screen-nav/screen-nav.tsx"
import { useNavDrawer } from "../../../../../src/browser/stores/nav-drawer.ts"
import type { FigurePreference } from "../../../../../src/shared/session/session-default.ts"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { EMPTY_NAV_DRAWER_SLOTS } from "../../../nav-drawer-slot.tsx"
import { stubPhoneWidth } from "../../../phone-width.ts"
import { queryClientWrapper } from "../../../query-client.tsx"
import { putSession } from "../../../session-store.ts"
import { openSettingsFace } from "./workflow-face.tsx"

// 設定の「新しいセッション」の面の、図の既定（`figurePreference`）の行。

beforeEach(() => {
  stubPhoneWidth(true)
})

afterEach(() => {
  cleanup()
  useNavDrawer.setState(useNavDrawer.getInitialState(), true)
  window.location.hash = ""
})

function renderWith(figurePreference: FigurePreference, sent: unknown[]): void {
  putSession(
    {
      ...INITIAL_SESSION_STATE,
      sessionDefault: { model: "opus", effort: "high", permissionMode: "plan", figurePreference },
    },
    (command) => sent.push(command),
  )
  render(<ScreenNav drawer={EMPTY_NAV_DRAWER_SLOTS} />, { wrapper: queryClientWrapper() })
}

function figureChoice(label: string): HTMLElement {
  return within(
    within(openSettingsFace("新しいセッション")).getByRole("radiogroup", {
      name: "新しいセッションの図の既定",
    }),
  ).getByRole("radio", { name: label })
}

describe("設定の歯車（新しいセッションの図の既定）", () => {
  it("選ぶと、いまのモデル・effort・許可モードと一緒に session.setSessionDefault を送る", () => {
    const sent: unknown[] = []
    renderWith("chart", sent)
    const text = figureChoice("文を主にする")
    expect(text.getAttribute("aria-checked")).toBe("false")

    fireEvent.click(text)

    expect(sent).toEqual([
      {
        procedure: "session.setSessionDefault",
        model: "opus",
        effort: "high",
        permissionMode: "plan",
        figurePreference: "text",
      },
    ])
  })

  it("届いた図の既定が選ばれた区切りに出る", () => {
    renderWith("text", [])

    expect(figureChoice("文を主にする").getAttribute("aria-checked")).toBe("true")
  })
})
