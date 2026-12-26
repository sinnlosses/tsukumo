import { ORPCError } from "@orpc/client"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { SessionSidebarOpener } from "../../../../../src/browser/components/frame/session-sidebar/components/session-sidebar-opener.tsx"
import { acquireOverlay } from "../../../../../src/browser/lib/open-overlay.ts"
import { useComposerFocus } from "../../../../../src/browser/stores/composer-focus.ts"
import { useInquiryJump } from "../../../../../src/browser/stores/inquiry-jump.ts"
import { useSessionSidebar } from "../../../../../src/browser/stores/session-sidebar.ts"
import { useSession } from "../../../../../src/browser/stores/session.ts"
import { FRAME_ERROR_REASON } from "../../../../../src/shared/frame-error-reason.ts"
import { fakeSessionOverview } from "../../../../fixture/session-overview.ts"
import {
  drawSlot,
  permissionOverview,
  renderSessionSidebar,
  rowSurfaceAt,
  sidebarRowAt,
} from "../../../session-sidebar-harness.tsx"

/** 上から `index` 番目（0 から）の行の「⋯」を開いて、「閉じる」の項目を返す。 */
function openedCloseItem(index: number): HTMLElement {
  const trigger = within(sidebarRowAt(index)).getByRole("button", { name: /の操作$/u })
  fireEvent.click(trigger)
  const menu = document.getElementById(trigger.getAttribute("aria-controls") ?? "")
  if (menu === null) {
    throw new Error("⋯ の一覧が無い")
  }
  return within(menu).getByRole("menuitem", { name: "閉じる" })
}

describe("SessionSidebar の行", () => {
  it("届いた並びのまま並べ、選んだ件の行だけセリフを出さない", () => {
    renderSessionSidebar([
      fakeSessionOverview(3, { latestSpeech: "3件目の架空のセリフ" }),
      fakeSessionOverview(1, { latestSpeech: "1件目の架空のセリフ" }),
      fakeSessionOverview(2, { status: "working", latestSpeech: "2件目の架空のセリフ" }),
    ])

    const [third, first, second] = [0, 1, 2].map((index) => sidebarRowAt(index).textContent)
    expect(third).toContain("作業ツリー-3")
    expect(third).toContain("3件目の架空のセリフ")
    expect(first).toContain("作業ツリー-1")
    expect(first).not.toContain("1件目の架空のセリフ")
    expect(rowSurfaceAt(1).getAttribute("aria-pressed")).toBe("true")
    expect(second).toContain("作業中")
    expect(second).toContain("2件目の架空のセリフ")
  })

  it("別の件の行を押すとその番号を選び、描き替わったあとで入力欄へフォーカスを移す", () => {
    const { selected } = renderSessionSidebar([fakeSessionOverview(1), fakeSessionOverview(2)])
    fireEvent.click(rowSurfaceAt(1))
    expect(selected).toEqual([2])
    expect(useComposerFocus.getState().signal).toBe(0)

    drawSlot(2)

    expect(useComposerFocus.getState().signal).toBe(1)
    expect(useInquiryJump.getState().jump.signal).toBe(0)
    expect(rowSurfaceAt(1).getAttribute("aria-pressed")).toBe("true")
  })

  it("描いている件の行を押すと、選び直さずに会話の画面へ戻る", () => {
    const { selected } = renderSessionSidebar([fakeSessionOverview(1), fakeSessionOverview(2)])
    window.location.hash = "#token-usage"

    fireEvent.click(rowSurfaceAt(0))

    expect(selected).toEqual([])
    expect(window.location.hash).not.toContain("token-usage")
  })
})

describe("SessionSidebar の移るボタンとキー", () => {
  const overviews = [
    fakeSessionOverview(1),
    permissionOverview(2),
    fakeSessionOverview(3),
    permissionOverview(4),
  ]
  const pressKey = (code: string): void => {
    fireEvent.keyDown(document.body, { code, ctrlKey: true, altKey: true })
  }

  it("頭のボタンは答え待ちの件数を出し、押すと次の答え待ちを選ぶ", () => {
    const { selected } = renderSessionSidebar(overviews)

    fireEvent.click(screen.getByRole("button", { name: /答え待ち 2/u }))

    expect(selected).toEqual([2])
  })

  it("⌃⌥A は次の答え待ち、⌃⌥ と数字はその番号の件を選び、無い番号では何もしない", () => {
    const { selected } = renderSessionSidebar(overviews)

    pressKey("KeyA")
    drawSlot(2)
    pressKey("KeyA")
    pressKey("Digit3")
    pressKey("Digit9")

    expect(selected).toEqual([2, 4, 3])
  })

  it("サイドバーを畳んでいても移り、重なる面が開いているあいだは移らない", () => {
    const { selected } = renderSessionSidebar(overviews)
    act(() => {
      useSessionSidebar.getState().toggle()
    })
    const release = acquireOverlay()
    pressKey("KeyA")
    expect(selected).toEqual([])

    release()
    pressKey("KeyA")

    expect(selected).toEqual([2])
  })

  it("ハブの iframe の中では読まない", () => {
    const { selected } = renderSessionSidebar(overviews)
    act(() => {
      useSessionSidebar.getState().follow({ embedded: true })
    })

    pressKey("KeyA")
    pressKey("Digit3")

    expect(selected).toEqual([])
  })
})

describe("SessionSidebar の畳む・開く", () => {
  const overviews = [fakeSessionOverview(1), permissionOverview(2), permissionOverview(3)]

  it("畳むと帯の開くボタンが答え待ちの件数を引き受け、押すと元の並びに戻る", () => {
    renderSessionSidebar(overviews)
    render(<SessionSidebarOpener />)
    expect(screen.queryByRole("button", { name: /セッションの一覧を開く/u })).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "セッションの一覧を畳む" }))
    expect(screen.queryAllByRole("listitem")).toEqual([])

    fireEvent.click(screen.getByRole("button", { name: "セッションの一覧を開く（答え待ち 2）" }))
    expect(screen.getAllByRole("listitem")).toHaveLength(3)
    expect(screen.queryByRole("button", { name: /セッションの一覧を開く/u })).toBeNull()
  })

  it("⌥ の2度押しで畳み、再読み込みのために畳んだことをタブに残す", () => {
    renderSessionSidebar(overviews)
    const tapOptionTwice = (): void => {
      fireEvent.keyDown(document.body, { code: "AltLeft" })
      fireEvent.keyDown(document.body, { code: "AltLeft" })
    }

    tapOptionTwice()
    expect(screen.queryAllByRole("listitem")).toEqual([])
    expect(sessionStorage.getItem("tsukumo-session-sidebar-folded")).toBe("true")

    tapOptionTwice()
    expect(screen.getAllByRole("listitem")).toHaveLength(3)
  })
})

describe("SessionSidebar の幅", () => {
  it("つまみは 240px から 480px まで動き、ダブルクリックで歯車の幅へ戻る", () => {
    renderSessionSidebar([fakeSessionOverview(1)])
    act(() => {
      useSessionSidebar.getState().follow({ defaultWidth: 300 })
    })
    const resizer = screen.getByRole("separator", { name: "サイドバーの幅" })
    const width = (): string | null => resizer.getAttribute("aria-valuenow")
    expect(width()).toBe("300")

    fireEvent.keyDown(resizer, { key: "Home" })
    expect(width()).toBe("240")
    fireEvent.keyDown(resizer, { key: "End" })
    expect(width()).toBe("480")

    fireEvent.doubleClick(resizer)
    expect(width()).toBe("300")
  })

  it("離す前に取り消すと、動かす前の幅へ戻る", () => {
    renderSessionSidebar([fakeSessionOverview(1)])
    const shownWidth = (): unknown => {
      const { placement } = useSessionSidebar.getState()
      return placement.kind === "beside" ? placement.width.now : placement.kind
    }
    act(() => {
      useSessionSidebar.getState().resize(400)
      useSessionSidebar.getState().dragWidth(260)
    })
    expect(shownWidth()).toBe(260)

    act(() => {
      useSessionSidebar.getState().cancelDrag()
    })

    expect(shownWidth()).toBe(400)
  })
})

describe("SessionSidebar の「閉じる」", () => {
  const overviews = [
    fakeSessionOverview(1),
    permissionOverview(2),
    fakeSessionOverview(3, { status: "done" }),
  ]

  it("終わっている件は確認なしで閉じ、断られたら行に理由を出す", async () => {
    const { sent } = renderSessionSidebar(overviews, {
      reply: () =>
        Promise.reject(
          new ORPCError("REFUSED", { data: { reason: FRAME_ERROR_REASON.sessionSlotVacant } }),
        ),
    })

    fireEvent.click(openedCloseItem(2))

    expect(sent).toMatchObject([{ procedure: "sessionRegistry.close", input: { slot: 3 } }])
    expect((await within(sidebarRowAt(2)).findByRole("alert")).textContent).toContain(
      FRAME_ERROR_REASON.sessionSlotVacant,
    )
  })

  it("答え待ちの件は確認を挟み、初めのフォーカスはキャンセルに置く", () => {
    const { sent } = renderSessionSidebar(overviews)

    fireEvent.click(openedCloseItem(1))
    const dialog = screen.getByRole("dialog", { name: "セッション 2 を閉じる" })
    expect(document.activeElement?.textContent).toBe("キャンセル")
    expect(sent).toEqual([])

    fireEvent.click(within(dialog).getByRole("button", { name: "閉じる" }))
    expect(sent).toMatchObject([{ procedure: "sessionRegistry.close", input: { slot: 2 } }])
  })

  it("サーバとの接続が切れているあいだは押せない", () => {
    renderSessionSidebar(overviews)
    act(() => {
      useSession.getState().setConnection("closed")
    })

    expect(openedCloseItem(2).getAttribute("aria-disabled")).toBe("true")
  })
})

describe("SessionSidebar の引き出し", () => {
  it("並べられない幅では開いたときだけ行を出し、行を押すと閉じる", () => {
    const { selected } = renderSessionSidebar([fakeSessionOverview(1), fakeSessionOverview(2)], {
      viewportWidth: 1000,
    })
    expect(screen.queryAllByRole("listitem")).toEqual([])

    act(() => {
      useSessionSidebar.getState().toggle()
    })
    fireEvent.click(rowSurfaceAt(1))

    expect(selected).toEqual([2])
    expect(useSessionSidebar.getState().placement).toEqual({ kind: "overlay", open: false })
  })

  const drawerOverviews = [fakeSessionOverview(1), permissionOverview(2)]
  const tapOptionTwice = (): void => {
    fireEvent.keyDown(document.body, { code: "AltLeft" })
    fireEvent.keyDown(document.body, { code: "AltLeft" })
  }
  const drawerOpen = (): boolean => {
    const { placement } = useSessionSidebar.getState()
    return placement.kind === "overlay" && placement.open
  }

  it("⌥ の2度押しで開き、同じキーで閉じる", () => {
    renderSessionSidebar(drawerOverviews, { viewportWidth: 1000 })

    tapOptionTwice()
    expect(screen.getAllByRole("listitem")).toHaveLength(2)

    tapOptionTwice()
    expect(drawerOpen()).toBe(false)
  })

  it("開いているあいだも ⌃⌥A で次の答え待ちへ移り、引き出しを閉じる", () => {
    const { selected } = renderSessionSidebar(drawerOverviews, { viewportWidth: 1000 })
    tapOptionTwice()

    fireEvent.keyDown(document.body, { code: "KeyA", ctrlKey: true, altKey: true })

    expect(selected).toEqual([2])
    expect(drawerOpen()).toBe(false)
  })

  it("引き出しの上に「閉じる」の確認が開いているあいだは、キーを読まない", () => {
    const { selected } = renderSessionSidebar(drawerOverviews, { viewportWidth: 1000 })
    tapOptionTwice()
    fireEvent.click(openedCloseItem(1))
    expect(screen.getByRole("dialog", { name: "セッション 2 を閉じる" })).toBeTruthy()

    tapOptionTwice()
    fireEvent.keyDown(document.body, { code: "KeyA", ctrlKey: true, altKey: true })

    expect(drawerOpen()).toBe(true)
    expect(selected).toEqual([])
  })
})
