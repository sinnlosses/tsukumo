import { act, fireEvent, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { useSession } from "../../../../../src/browser/stores/session.ts"
import { useTaskIntake } from "../../../../../src/browser/stores/task-intake.ts"
import { fakeSessionOverview } from "../../../../fixture/session-overview.ts"
import { checkedTaskIntakeRequestId } from "../../../../fixture/task-intake.ts"
import {
  permissionOverview,
  putOverviews,
  renderSessionSidebar,
} from "../../../session-sidebar-harness.tsx"

const STOP_NAME = "止めて終わる"

/** 下端の「⋯」を開いて返す「止めて終わる」の項目。 */
function stopItem(): HTMLElement {
  const trigger = screen.getByRole("button", { name: /^サーバの操作/u })
  if (trigger.getAttribute("aria-expanded") !== "true") {
    fireEvent.click(trigger)
  }
  return screen.getByRole("menuitem", { name: /止めて終わる/u })
}

function openedDialog(): HTMLElement {
  fireEvent.click(stopItem())
  return screen.getByRole("dialog", { name: "tsukumo を止めて終わる" })
}

describe("SessionSidebar の「止めて終わる」", () => {
  it("途切れる件数を言う確認を挟み、キャンセルすると何も送らず、押し切るとサーバの終了を頼む", () => {
    const { sent } = renderSessionSidebar([
      fakeSessionOverview(1, { status: "working" }),
      permissionOverview(2),
      fakeSessionOverview(3, { status: "done" }),
    ])

    const cancelled = openedDialog()
    expect(document.activeElement?.textContent).toBe("キャンセル")
    expect(cancelled.textContent).toContain("作業中 1 件・答え待ち 1 件")
    fireEvent.click(within(cancelled).getByRole("button", { name: "キャンセル" }))
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(sent).toEqual([])

    fireEvent.click(within(openedDialog()).getByRole("button", { name: STOP_NAME }))
    expect(sent).toMatchObject([{ procedure: "sessionRegistry.stopServer" }])
    expect(stopItem().getAttribute("aria-disabled")).toBe("true")
  })

  it("途切れる件が無くても確認を挟み、件数は言わない", () => {
    const { sent } = renderSessionSidebar([fakeSessionOverview(1, { status: "done" })])

    const dialog = openedDialog()
    expect(dialog.textContent).not.toContain("件")
    expect(sent).toEqual([])

    // 待っているあいだに作業が始まったら、言い直す。
    putOverviews([fakeSessionOverview(1, { status: "working" })])
    expect(dialog.textContent).toContain("作業中 1 件")
  })

  it("処理中の受付の依頼があれば、その件数も言う", () => {
    renderSessionSidebar([fakeSessionOverview(1, { status: "done" })])
    act(() => {
      useTaskIntake.getState().receive({
        startedAt: 1,
        workplaces: [],
        requests: [
          {
            id: checkedTaskIntakeRequestId("架空-1"),
            text: "架空の依頼",
            workplace: { home: "/架空の本体", homeName: "架空" },
            progress: { kind: "working" },
          },
        ],
      })
    })

    expect(openedDialog().textContent).toContain("処理中の受付の依頼が 1 件ある")
  })

  it("届かなければ知らせて押し直せるようにし、接続が切れているあいだは押せない", async () => {
    renderSessionSidebar([fakeSessionOverview(1)], {
      reply: () => Promise.reject(new Error("架空の切断")),
    })

    fireEvent.click(within(openedDialog()).getByRole("button", { name: STOP_NAME }))
    expect((await screen.findByRole("alert")).textContent).toContain("届かなかった")
    expect(stopItem().getAttribute("aria-disabled")).not.toBe("true")

    act(() => {
      useSession.getState().setConnection("closed")
    })
    expect(stopItem().getAttribute("aria-disabled")).toBe("true")
  })
})
