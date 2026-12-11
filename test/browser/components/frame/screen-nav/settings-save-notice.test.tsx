import { ORPCError } from "@orpc/client"
import { fireEvent, render, waitFor, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { ScreenNav } from "../../../../../src/browser/components/frame/screen-nav/screen-nav.tsx"
import type { CommandRefusalReason } from "../../../../../src/shared/command.ts"
import { FRAME_ERROR_REASON } from "../../../../../src/shared/frame-error-reason.ts"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { EMPTY_NAV_DRAWER_SLOTS } from "../../../nav-drawer-slot.tsx"
import { queryClientWrapper } from "../../../query-client.tsx"
import { putSession, type SentCommand } from "../../../session-store.ts"
import { openSettingsFace } from "./workflow-face.tsx"

// 設定を覚えるのを断られたとき、面の頭の「保存先」の行の下に出す理由の1行。

function openRevealFace(answer: (command: SentCommand) => unknown): HTMLElement {
  putSession(INITIAL_SESSION_STATE, answer)
  render(<ScreenNav drawer={EMPTY_NAV_DRAWER_SLOTS} />, { wrapper: queryClientWrapper() })
  return openSettingsFace("演出")
}

function refused(reason: CommandRefusalReason): Promise<never> {
  return Promise.reject(new ORPCError("REFUSED", { data: { reason } }))
}

function radio(dialog: HTMLElement, group: string, label: string): HTMLElement {
  return within(within(dialog).getByRole("radiogroup", { name: group })).getByRole("radio", {
    name: label,
  })
}

function noticeShown(dialog: HTMLElement, reason: CommandRefusalReason): boolean {
  return within(dialog).queryByText(reason) !== null
}

describe("設定を覚えられなかったときの知らせ", () => {
  it("断られたら理由の定型文を出し、次に覚えられたら消す", async () => {
    let refusing = true
    const dialog = openRevealFace((command) =>
      refusing && command.procedure === "session.setGearPreference"
        ? refused(FRAME_ERROR_REASON.gearPreferenceFailed)
        : undefined,
    )

    fireEvent.click(radio(dialog, "書き上げる演出の速さ", "速い"))
    await waitFor(() => {
      expect(noticeShown(dialog, FRAME_ERROR_REASON.gearPreferenceFailed)).toBe(true)
    })

    refusing = false
    fireEvent.click(radio(dialog, "書き上げる演出の速さ", "切る"))
    await waitFor(() => {
      expect(noticeShown(dialog, FRAME_ERROR_REASON.gearPreferenceFailed)).toBe(false)
    })
  })

  it("歯車の欄でない設定（話しかける間合い）が断られても、同じ1行に理由を出す", async () => {
    const dialog = openRevealFace((command) =>
      command.procedure === "session.setSpeakingPace"
        ? refused(FRAME_ERROR_REASON.speakingPaceFailed)
        : undefined,
    )

    fireEvent.click(radio(dialog, "話しかける間合い（待ちの一言）", "5分"))

    await waitFor(() => {
      expect(noticeShown(dialog, FRAME_ERROR_REASON.speakingPaceFailed)).toBe(true)
    })
  })
})
