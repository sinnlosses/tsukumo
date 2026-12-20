import { fireEvent, render, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { ScreenNav } from "../../../../../src/browser/components/frame/screen-nav/screen-nav.tsx"
import type { ReportBodyForm } from "../../../../../src/shared/session/session-default.ts"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { EMPTY_NAV_DRAWER_SLOTS } from "../../../nav-drawer-slot.tsx"
import { queryClientWrapper } from "../../../query-client.tsx"
import { putSession, sentTo, type SentCommand } from "../../../session-store.ts"
import { openSettingsFace } from "./workflow-face.tsx"

// 設定の「新しいセッション」の面の、本文の組み方（`reportBodyForm`）の行。

afterEach(() => {
  window.location.hash = ""
})

function renderWith(reportBodyForm: ReportBodyForm, sent: SentCommand[]): void {
  putSession(
    {
      ...INITIAL_SESSION_STATE,
      sessionDefault: {
        model: "opus",
        effort: "high",
        permissionMode: "plan",
        figurePreference: "chart",
        reportBodyForm,
      },
    },
    (command) => sent.push(command),
  )
  render(<ScreenNav drawer={EMPTY_NAV_DRAWER_SLOTS} />, { wrapper: queryClientWrapper() })
}

function bodyFormChoice(label: string): HTMLElement {
  return within(
    within(openSettingsFace("新しいセッション")).getByRole("radiogroup", {
      name: "新しいセッションの本文の組み方",
    }),
  ).getByRole("radio", { name: label })
}

describe("設定の歯車（新しいセッションの本文の組み方）", () => {
  it("スライドを選ぶと、本文の組み方だけを session.setSessionDefault で送る", () => {
    const sent: SentCommand[] = []
    renderWith("sections", sent)
    const slides = bodyFormChoice("スライド")
    expect(slides.getAttribute("aria-checked")).toBe("false")

    fireEvent.click(slides)

    expect(sentTo(sent, "session.setSessionDefault")).toEqual([
      { procedure: "session.setSessionDefault", reportBodyForm: "slides" },
    ])
  })

  it("届いた本文の組み方が選ばれた区切りに出る", () => {
    renderWith("slides", [])

    expect(bodyFormChoice("スライド").getAttribute("aria-checked")).toBe("true")
  })
})
