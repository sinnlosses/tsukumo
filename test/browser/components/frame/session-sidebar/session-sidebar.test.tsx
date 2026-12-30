import { ORPCError } from "@orpc/client"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { describe, expect, it, onTestFinished, vi } from "vitest"

import { SessionSidebarOpener } from "../../../../../src/browser/components/frame/session-sidebar/components/session-sidebar-opener.tsx"
import { acquireOverlay } from "../../../../../src/browser/lib/open-overlay.ts"
import { useComposerFocus } from "../../../../../src/browser/stores/composer-focus.ts"
import { useInquiryJump } from "../../../../../src/browser/stores/inquiry-jump.ts"
import { useSessionSidebar } from "../../../../../src/browser/stores/session-sidebar.ts"
import { useSession } from "../../../../../src/browser/stores/session.ts"
import { FRAME_ERROR_REASON } from "../../../../../src/shared/frame-error-reason.ts"
import { fakeSessionOverview, shownProgress } from "../../../../fixture/session-overview.ts"
import { checkedSessionSlot } from "../../../../fixture/session-slot.ts"
import { rpcError, rpcOutput } from "../../../rpc-fetch-stub.ts"
import {
  callCountOf,
  completedOverview,
  drawSlot,
  openedCloseItem,
  openedMenuItem,
  openVacantRows,
  permissionOverview,
  putOverviews,
  putRestorations,
  renderSessionSidebar,
  rowSurfaceAt,
  sidebarRowAt,
  worktreeReply,
} from "../../../session-sidebar-harness.tsx"

function emphasisAt(index: number): string | null | undefined {
  return sidebarRowAt(index).querySelector("[data-emphasis]")?.getAttribute("data-emphasis")
}

describe("SessionSidebar の行", () => {
  it("届いた並びのまま並べ、選んだ件の行だけセリフを出さない", () => {
    renderSessionSidebar([
      fakeSessionOverview(3, { status: "working", latestSpeech: "3件目の架空のセリフ" }),
      fakeSessionOverview(1, { status: "working", latestSpeech: "1件目の架空のセリフ" }),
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

  it.each<{
    readonly standing: string
    readonly patch: Parameters<typeof fakeSessionOverview>[1]
    readonly emphasis: string
    readonly word: string
    readonly phase: boolean
    readonly speech: boolean
  }>([
    {
      standing: "答え待ち",
      patch: { status: "awaiting-answer", progress: shownProgress() },
      emphasis: "strong",
      word: "●答え待ち",
      phase: true,
      speech: true,
    },
    {
      standing: "失敗",
      patch: { status: "failed", failure: { kind: "max-turns" }, progress: shownProgress() },
      emphasis: "strong",
      word: "✕失敗",
      phase: true,
      speech: false,
    },
    {
      standing: "完了",
      patch: { status: "done", progress: shownProgress() },
      emphasis: "strong",
      word: "✓完了",
      phase: false,
      speech: true,
    },
    {
      standing: "見終わった完了",
      patch: { status: "done" },
      emphasis: "weak",
      word: "✓完了",
      phase: false,
      speech: false,
    },
    {
      standing: "作業中",
      patch: { status: "working", progress: shownProgress() },
      emphasis: "weak",
      word: "作業中",
      phase: true,
      speech: true,
    },
    {
      standing: "停止",
      patch: { status: "stopped", progress: shownProgress() },
      emphasis: "weak",
      word: "‖止めた",
      phase: true,
      speech: false,
    },
    {
      standing: "待機中",
      patch: { status: "none" },
      emphasis: "weak",
      word: "待機中",
      phase: false,
      speech: false,
    },
  ])(
    "$standing の行は、名前の強弱・状態・フェーズ・セリフを状態に合わせ、選ぶと名前を強くしてセリフを出さない",
    ({ patch, emphasis, word, phase, speech }) => {
      const shown = { ...patch, latestSpeech: "架空のセリフ" }
      renderSessionSidebar([fakeSessionOverview(1, shown), fakeSessionOverview(2, shown)])

      const [selected, row] = [sidebarRowAt(0), sidebarRowAt(1)].map((element) => ({
        emphasis: element.querySelector("[data-emphasis]")?.getAttribute("data-emphasis"),
        text: element.textContent,
      }))
      expect(row?.emphasis).toBe(emphasis)
      expect(row?.text).toContain(word)
      expect(row?.text.includes("2/3架空のフェーズB")).toBe(phase)
      expect(row?.text.includes("架空のセリフ")).toBe(speech)
      expect(selected?.emphasis).toBe("strong")
      expect(selected?.text).toContain(word)
      expect(selected?.text.includes("2/3架空のフェーズB")).toBe(phase)
      expect(selected?.text).not.toContain("架空のセリフ")
    },
  )

  it("完了した件は、選ぶか選んだまま完了すると見終わった行になり、次の依頼が完了すると強い行に戻る", () => {
    renderSessionSidebar([
      fakeSessionOverview(1, { status: "working", progress: shownProgress() }),
      completedOverview(2, 100),
    ])
    expect(emphasisAt(1)).toBe("strong")

    putOverviews([completedOverview(1, 200), completedOverview(2, 100)])
    drawSlot(2)
    expect(emphasisAt(0)).toBe("weak")
    expect(sidebarRowAt(0).textContent).not.toContain("架空の締め")

    drawSlot(1)
    expect(emphasisAt(1)).toBe("weak")

    putOverviews([completedOverview(1, 200), completedOverview(2, 300)])
    expect(emphasisAt(1)).toBe("strong")
    expect(sidebarRowAt(1).textContent).toContain("架空の締め")
  })

  it("戻す途中の行は操作を持たず、戻せなかった行は理由を出して「行を消す」でその番号を頼む", () => {
    const { sent } = renderSessionSidebar([fakeSessionOverview(1)])
    putRestorations([
      { slot: checkedSessionSlot(2), cwd: "/架空/作業ツリー-2", state: { kind: "restoring" } },
      {
        slot: checkedSessionSlot(3),
        cwd: "/架空/作業ツリー-3",
        state: { kind: "failed", reason: "cwd-missing" },
      },
    ])

    expect(sidebarRowAt(1).textContent).toContain("作業ツリー-2戻している")
    expect(within(sidebarRowAt(1)).queryByRole("button")).toBeNull()
    expect(sidebarRowAt(2).textContent).toContain("作業ツリー-3失敗作業ディレクトリが無い")
    fireEvent.click(openedMenuItem(2, "行を消す"))

    expect(sent).toEqual([{ procedure: "sessionRegistry.dismissRestoration", input: { slot: 3 } }])
  })

  it("部屋の名前は行ごとの番号から決まり、2行で違う", () => {
    renderSessionSidebar([fakeSessionOverview(1), fakeSessionOverview(2)])

    expect(sidebarRowAt(0).textContent).toContain("空色の間")
    expect(sidebarRowAt(1).textContent).toContain("若葉の間")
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

  it("失敗と完了のボタンは行の順に移り、見終わった完了は件数から外れ、⌃⌥A は答え待ちだけを巡る", () => {
    const failed = { status: "failed", progress: shownProgress() } as const
    const { selected } = renderSessionSidebar([
      fakeSessionOverview(1),
      fakeSessionOverview(2, failed),
      completedOverview(3, 100),
      permissionOverview(4),
      completedOverview(5, 100),
      fakeSessionOverview(6, failed),
    ])

    for (const slot of [2, 6]) {
      fireEvent.click(screen.getByRole("button", { name: "失敗 2件。次へ移る" }))
      drawSlot(slot)
    }
    fireEvent.click(screen.getByRole("button", { name: "完了 2件。次へ移る" }))
    drawSlot(3)
    fireEvent.click(screen.getByRole("button", { name: "完了 1件。次へ移る" }))
    drawSlot(5)
    expect(screen.queryByRole("button", { name: /^完了/u })).toBeNull()
    pressKey("KeyA")
    drawSlot(4)
    pressKey("KeyA")

    expect(selected).toEqual([2, 6, 3, 5, 4])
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
})

describe("SessionSidebar の群", () => {
  it("リポジトリの見出しの下に作業ツリーの順で並べ、⌃⌥A と頭のボタンも同じ順で移る", async () => {
    const { selected } = renderSessionSidebar(
      [fakeSessionOverview(1), permissionOverview(2), permissionOverview(3)],
      {
        rpcReply: worktreeReply({ 1: "/架空/本体", 2: "/架空/作業-2", 3: "/架空/本体" }),
      },
    )
    const group = await screen.findByRole("region", { name: "架空のリポジトリ" })
    expect(within(group).getByRole("heading").textContent).toContain("セッション 3")
    expect(within(group).getAllByRole("listitem")).toHaveLength(3)

    fireEvent.click(screen.getByRole("button", { name: /答え待ち 2/u }))
    drawSlot(3)
    fireEvent.keyDown(document.body, { code: "KeyA", ctrlKey: true, altKey: true })

    expect(selected).toEqual([3, 2])
  })

  it("描く件を替えても群を残し、作業ツリーの一覧を読み直さない", async () => {
    const sidebar = renderSessionSidebar([fakeSessionOverview(1), fakeSessionOverview(2)], {
      rpcReply: worktreeReply({ 1: "/架空/本体", 2: "/架空/本体" }),
    })
    await screen.findByRole("region", { name: "架空のリポジトリ" })
    await openVacantRows()
    expect(sidebarRowAt(2).textContent).toContain("セッションなし・架空の枝")

    drawSlot(2)

    expect(screen.getByRole("region", { name: "架空のリポジトリ" })).toBeTruthy()
    expect(callCountOf(sidebar, "worktree/list")).toBe(1)
  })

  it("件が加わると、前の並びを残したまま一覧と様子を読み直す", async () => {
    const sidebar = renderSessionSidebar([fakeSessionOverview(1)], {
      rpcReply: worktreeReply({ 1: "/架空/本体" }),
    })
    await screen.findByRole("region", { name: "架空のリポジトリ" })

    putOverviews([fakeSessionOverview(1), fakeSessionOverview(2, { cwd: "/架空/作業-2" })])

    expect(sidebarRowAt(1).textContent).toContain("作業-2")
    expect(within(screen.getByRole("region")).getAllByRole("listitem")).toHaveLength(2)
    await waitFor(() => {
      expect(callCountOf(sidebar, "worktree/list")).toBe(2)
      expect(callCountOf(sidebar, "worktree/states")).toBe(2)
    })
  })

  it("同じ作業ツリーの件とセッションの無い作業ツリーの行に様子の字を出す", async () => {
    renderSessionSidebar([fakeSessionOverview(1), fakeSessionOverview(2)], {
      rpcReply: worktreeReply({ 1: "/架空/本体", 2: "/架空/本体" }, () =>
        rpcOutput([
          { kind: "read", path: "/架空/本体", text: "↑3・架空のタスク" },
          { kind: "unreadable", path: "/架空/作業-2" },
        ]),
      ),
    })

    await openVacantRows()
    await screen.findByText("読めない")
    expect(sidebarRowAt(0).textContent).toContain("↑3・架空のタスク")
    expect(sidebarRowAt(1).textContent).toContain("↑3・架空のタスク")
    expect(sidebarRowAt(2).textContent).toContain("読めない")
  })

  it("30秒おきに一覧と様子を読み直し、様子の読みが落ちたら「読めない」にする", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const replies = [rpcOutput([{ kind: "read", path: "/架空/本体", text: "↓1" }])]
    const sidebar = renderSessionSidebar([fakeSessionOverview(1)], {
      rpcReply: worktreeReply({ 1: "/架空/本体" }, () => replies.shift() ?? rpcError(500)),
    })
    await screen.findByText("↓1")

    await act(() => vi.advanceTimersByTimeAsync(30_000))

    expect(await screen.findAllByText("読めない")).toHaveLength(2)
    expect(callCountOf(sidebar, "worktree/list")).toBe(2)
  })
})

describe("SessionSidebar の畳む・開く", () => {
  const overviews = [fakeSessionOverview(1), permissionOverview(2), permissionOverview(3)]

  const foldButton = (): HTMLElement | null =>
    screen.queryByRole("button", { name: "セッションの一覧を畳む" })

  it("畳むと顔の列が残り、帯には開くボタンを出さず、列の開くボタンで元の並びに戻る", () => {
    renderSessionSidebar(overviews)
    render(<SessionSidebarOpener />)

    fireEvent.click(foldButton() ?? document.body)
    expect(screen.getByRole("button", { name: "2 若葉の間・答え待ち" })).toBeTruthy()
    expect(screen.queryByText("作業ツリー-1")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "セッションの一覧を開く" }))
    expect(screen.getByText("作業ツリー-1")).toBeTruthy()
    expect(screen.queryByRole("button", { name: /セッションの一覧を開く/u })).toBeNull()
  })

  it("⌥ の2度押しで畳み、再読み込みのために畳んだことをタブに残す", () => {
    renderSessionSidebar(overviews)
    const tapOptionTwice = (): void => {
      fireEvent.keyDown(document.body, { code: "AltLeft" })
      fireEvent.keyDown(document.body, { code: "AltLeft" })
    }

    tapOptionTwice()
    expect(foldButton()).toBeNull()
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(sessionStorage.getItem("tsukumo-session-sidebar-folded")).toBe("true")

    tapOptionTwice()
    expect(foldButton()).not.toBeNull()
  })

  it.each([
    ["並べた", 1920, []],
    ["畳んだ", 1920, ["セッションの一覧を畳む"]],
    ["ドック", 1440, []],
    ["ドックから全体を開いた", 1440, ["セッションの一覧を開く"]],
  ])("%s置き方でも、サイドバーの設定の入口は1つ", (_name, viewportWidth, presses) => {
    renderSessionSidebar(overviews, { viewportWidth })

    for (const name of presses) {
      fireEvent.click(screen.getByRole("button", { name }))
    }

    expect(screen.getAllByRole("button", { name: "設定" })).toHaveLength(1)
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
