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
import {
  type ChooseProjectFolderReply,
  projectRequestSchema,
} from "../../../../../src/shared/worktree/project.ts"
import type {
  CreateWorktreeReply,
  CreationChoice,
  WorktreeCreation,
} from "../../../../../src/shared/worktree/worktree-creation.ts"
import type {
  InspectWorktreeReply,
  RemoveWorktreeReply,
  WorktreeInspection,
} from "../../../../../src/shared/worktree/worktree-removal.ts"
import { fakeSessionOverview } from "../../../../fixture/session-overview.ts"
import { checkedSessionSlot } from "../../../../fixture/session-slot.ts"
import { type RpcCall, rpcError, rpcOutput, type RpcStubReply } from "../../../rpc-fetch-stub.ts"
import {
  drawSlot,
  permissionOverview,
  putOverviews,
  putRestorations,
  type RenderedSidebar,
  renderSessionSidebar,
  rowSurfaceAt,
  sidebarRowAt,
} from "../../../session-sidebar-harness.tsx"

/** 上から `index` 番目（0 から）の行の「⋯」を開いて、`name` の項目を返す。 */
function openedMenuItem(index: number, name: string): HTMLElement {
  const trigger = within(sidebarRowAt(index)).getByRole("button", { name: /の操作$/u })
  fireEvent.click(trigger)
  const menu = document.getElementById(trigger.getAttribute("aria-controls") ?? "")
  if (menu === null) {
    throw new Error("⋯ の一覧が無い")
  }
  return within(menu).getByRole("menuitem", { name })
}

function openedCloseItem(index: number): HTMLElement {
  return openedMenuItem(index, "閉じる")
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

/** 本体と作業-2 のある架空のリポジトリ1つ。番号の件をその順の作業ツリーに置く。 */
function worktreeReply(
  placements: Readonly<Record<number, string>>,
  states: () => RpcStubReply = () => rpcOutput([]),
  creations: readonly WorktreeCreation[] = [],
) {
  return ({ procedure }: RpcCall): RpcStubReply =>
    procedure === "worktree/states"
      ? states()
      : rpcOutput({
          home: "/架空",
          repositories: [
            {
              name: "架空のリポジトリ",
              path: "/架空/本体",
              worktrees: [
                { path: "/架空/本体", branch: "main", removable: false },
                { path: "/架空/作業-2", branch: "架空の枝", removable: true },
              ],
              lanesReadable: true,
              creations,
            },
          ],
          placements: Object.entries(placements).map(([slot, worktree]) => ({
            slot: Number(slot),
            worktree,
          })),
        })
}

/** `procedure` を呼んだ回数。 */
function callCountOf(sidebar: RenderedSidebar, procedure: string): number {
  return sidebar.rpcCalls().filter((call) => call.procedure === procedure).length
}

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

const CREATION_CHOICES = [
  {
    repository: { name: "架空のリポジトリ", path: "/架空/本体" },
    name: "作業-3",
    series: { base: "作業", min: 2, max: 2 },
    parent: "/架空",
    branches: ["main", "架空の枝"],
    hasLockfile: true,
  },
] satisfies readonly CreationChoice[]

/** 作業ツリーの操作に答える代役。`creations` は一覧に載せる作成の行で、`create` は作る頼みへの答え。 */
function worktreeServer(
  create: CreateWorktreeReply = { kind: "accepted", id: 2, place: "/架空/作業-3" },
) {
  const server: { creations: readonly WorktreeCreation[] } = { creations: [] }
  const creating: WorktreeCreation = {
    id: 2,
    place: "/架空/作業-3",
    name: "作業-3",
    state: { kind: "creating", step: "install" },
  }
  return {
    server,
    rpcReply: (call: RpcCall): RpcStubReply => {
      switch (call.procedure) {
        case "worktree/creationChoices":
          return rpcOutput(CREATION_CHOICES)
        case "worktree/create":
          server.creations = create.kind === "accepted" ? [creating] : []
          return rpcOutput(create)
        case "worktree/dismissCreation":
          server.creations = []
          return rpcOutput(undefined)
        default:
          return worktreeReply({ 1: "/架空/本体" }, undefined, server.creations)(call)
      }
    },
  }
}

/** `worktreeServer` が受ける作成より前の、同じ置き場の失敗。 */
const FAILED_CREATION = {
  id: 1,
  place: "/架空/作業-3",
  name: "作業-3",
  state: { kind: "creation-failed", message: "作業ツリーを作れなかった（架空の理由）" },
} satisfies WorktreeCreation

const WORKTREE_BUTTON = "架空のリポジトリに作業ツリーを追加"

/** 見出しの「作業ツリーを追加」から、既定の名前の作業ツリーを作る。 */
async function createWorktreeFromHeading(): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: WORKTREE_BUTTON }))
  fireEvent.keyDown(await screen.findByRole("textbox", { name: "名前" }), { key: "Enter" })
}

/** `name` のボタンで一覧を開いて、その一覧を返す。 */
function openedMenu(name: string): HTMLElement {
  const trigger = screen.getByRole("button", { name })
  fireEvent.click(trigger)
  const menu = document.getElementById(trigger.getAttribute("aria-controls") ?? "")
  if (menu === null) {
    throw new Error("一覧が無い")
  }
  return menu
}

describe("SessionSidebar のセッションを始める・作業ツリーを作る", () => {
  it("セッションの無い作業ツリーの行で始めると、加わった件が並んでから選ぶ", async () => {
    const { rpcReply } = worktreeServer()
    const { selected, sent } = renderSessionSidebar([fakeSessionOverview(1)], {
      rpcReply,
      reply: () => Promise.resolve(2),
    })

    fireEvent.click(await screen.findByRole("button", { name: "作業-2でセッションを始める" }))
    await waitFor(() => {
      expect(sent).toEqual([
        { procedure: "sessionRegistry.add", slot: undefined, input: { cwd: "/架空/作業-2" } },
      ])
    })
    expect(selected).toEqual([])
    putOverviews([fakeSessionOverview(1), fakeSessionOverview(2, { cwd: "/架空/作業-2" })])

    await waitFor(() => {
      expect(selected).toEqual([2])
    })
  })

  it("始めるのを断られたら、理由をその行の下に出す", async () => {
    const reason = FRAME_ERROR_REASON.sessionAddWorktreeBusy
    renderSessionSidebar([fakeSessionOverview(1)], {
      rpcReply: worktreeServer().rpcReply,
      reply: () =>
        Promise.reject(new ORPCError("REFUSED", { defined: true, status: 400, data: { reason } })),
    })

    fireEvent.click(await screen.findByRole("button", { name: "作業-2でセッションを始める" }))

    expect((await screen.findByRole("alert")).textContent).toBe(reason)
    expect(sidebarRowAt(1).textContent).toContain(reason)
  })

  it("「セッションを追加」は始める場所を並べ、件のある場所を選ぶと2件目が加わる", async () => {
    const { selected, sent } = renderSessionSidebar([fakeSessionOverview(1)], {
      rpcReply: worktreeServer().rpcReply,
      reply: () => Promise.resolve(2),
    })
    await screen.findByRole("button", { name: WORKTREE_BUTTON })

    const menu = openedMenu("架空のリポジトリにセッションを追加")
    const places = within(menu).getAllByRole("menuitem")
    expect(places.map((place) => place.textContent)).toEqual([
      "本体main・セッション 1",
      "作業-2架空の枝・セッションなし",
    ])
    fireEvent.click(places[0] ?? menu)
    await waitFor(() => {
      expect(sent).toEqual([
        { procedure: "sessionRegistry.add", slot: undefined, input: { cwd: "/架空/本体" } },
      ])
    })
    putOverviews([fakeSessionOverview(1), fakeSessionOverview(2, { cwd: "/架空/本体" })])

    await waitFor(() => {
      expect(selected).toEqual([2])
    })
  })

  it("行の無い場所で始めるのを断られたら、理由を見出しの下に出す", async () => {
    const reason = FRAME_ERROR_REASON.sessionAddWorktreeBusy
    renderSessionSidebar([fakeSessionOverview(1)], {
      rpcReply: worktreeServer().rpcReply,
      reply: () =>
        Promise.reject(new ORPCError("REFUSED", { defined: true, status: 400, data: { reason } })),
    })
    await screen.findByRole("button", { name: WORKTREE_BUTTON })

    const menu = openedMenu("架空のリポジトリにセッションを追加")
    fireEvent.click(within(menu).getByRole("menuitem", { name: /本体/u }))

    expect((await screen.findByRole("alert")).textContent).toBe(reason)
  })

  it("セッションを始める印を外して追加すると、作るだけにして、その作業ツリーの「始める」へ移る", async () => {
    const { rpcReply } = worktreeServer({ kind: "accepted", id: 2, place: "/架空/作業-2" })
    const sidebar = renderSessionSidebar([fakeSessionOverview(1)], { rpcReply })
    fireEvent.click(await screen.findByRole("button", { name: WORKTREE_BUTTON }))
    const dialog = screen.getByRole("dialog", { name: WORKTREE_BUTTON })
    fireEvent.click(
      await within(dialog).findByRole("switch", { name: "追加したあとにセッションを始める" }),
    )

    fireEvent.click(within(dialog).getByRole("button", { name: "追加する" }))

    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "作業-2でセッションを始める" }),
      )
    })
    expect(
      sidebar.rpcCalls().find(({ procedure }) => procedure === "worktree/create")?.input,
    ).toMatchObject({ startSession: false })
    putOverviews([fakeSessionOverview(1), fakeSessionOverview(2, { cwd: "/架空/作業-2" })])
    expect(sidebar.selected).toEqual([])
  })

  it("名前の欄の、Safari が変換の確定で送る Enter（keyCode 229）では作成しない", async () => {
    const { rpcReply } = worktreeServer()
    const sidebar = renderSessionSidebar([fakeSessionOverview(1)], { rpcReply })
    fireEvent.click(await screen.findByRole("button", { name: WORKTREE_BUTTON }))
    const dialog = screen.getByRole("dialog", { name: WORKTREE_BUTTON })
    const name = await within(dialog).findByRole<HTMLInputElement>("textbox", { name: "名前" })

    const passed = fireEvent.keyDown(name, { key: "Enter", isComposing: false, keyCode: 229 })

    expect(passed).toBe(true)
    expect(sidebar.rpcCalls().map(({ procedure }) => procedure)).not.toContain("worktree/create")
    expect(screen.getByRole("dialog", { name: WORKTREE_BUTTON })).toBe(dialog)
  })

  it("「作業ツリーを追加」で作ると、作成の行を1秒おきに読み直し、現れた件を選ぶ", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const { rpcReply } = worktreeServer()
    const sidebar = renderSessionSidebar([fakeSessionOverview(1)], { rpcReply })
    fireEvent.click(await screen.findByRole("button", { name: WORKTREE_BUTTON }))
    const dialog = screen.getByRole("dialog", { name: WORKTREE_BUTTON })
    const name = await within(dialog).findByRole<HTMLInputElement>("textbox", { name: "名前" })
    expect(document.activeElement).toBe(name)
    expect(dialog.textContent).toContain("~/作業-3")

    fireEvent.keyDown(name, { key: "Enter" })

    const row = await screen.findByText("依存を入れている（pnpm install）…")
    expect(row.closest("li")?.textContent).toContain("作業-3")
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(
      sidebar.rpcCalls().find(({ procedure }) => procedure === "worktree/create")?.input,
    ).toEqual({
      repository: "/架空/本体",
      name: "作業-3",
      branch: "作業-3",
      base: "main",
      install: true,
      startSession: true,
    })
    const reads = callCountOf(sidebar, "worktree/list")
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(callCountOf(sidebar, "worktree/list")).toBeGreaterThan(reads)

    putOverviews([fakeSessionOverview(1), fakeSessionOverview(2, { cwd: "/架空/作業-3" })])

    expect(sidebar.selected).toEqual([2])
  })

  it("前の失敗の行が残っているうちに同じ名前で作り直しても、現れた件を選ぶ", async () => {
    const { server, rpcReply } = worktreeServer()
    server.creations = [FAILED_CREATION]
    let retried = false
    const { selected } = renderSessionSidebar([fakeSessionOverview(1)], {
      rpcReply: (call) => {
        retried ||= call.procedure === "worktree/create"
        return retried && call.procedure === "worktree/list" ? { kind: "pending" } : rpcReply(call)
      },
    })
    await screen.findByText(FAILED_CREATION.state.message)

    await createWorktreeFromHeading()
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    putOverviews([fakeSessionOverview(1), fakeSessionOverview(2, { cwd: "/架空/作業-3" })])

    expect(selected).toEqual([2])
  })

  it("作るのに失敗したら、あとからその作業ツリーに現れた件は選ばない", async () => {
    const { server, rpcReply } = worktreeServer()
    const { selected } = renderSessionSidebar([fakeSessionOverview(1)], { rpcReply })
    await createWorktreeFromHeading()
    await screen.findByText("依存を入れている（pnpm install）…")

    server.creations = [{ ...FAILED_CREATION, id: 2 }]
    putOverviews([fakeSessionOverview(1), fakeSessionOverview(2, { cwd: "/架空/作業-2" })])
    await screen.findByText(FAILED_CREATION.state.message)
    putOverviews([fakeSessionOverview(1), fakeSessionOverview(3, { cwd: "/架空/作業-3" })])

    expect(selected).toEqual([])
  })

  it("作るのを断られたら、ダイアログを開いたまま理由を出す", async () => {
    const { rpcReply } = worktreeServer({ kind: "refused", reason: "架空の断り" })
    renderSessionSidebar([fakeSessionOverview(1)], { rpcReply })
    fireEvent.click(await screen.findByRole("button", { name: WORKTREE_BUTTON }))
    const dialog = screen.getByRole("dialog", { name: WORKTREE_BUTTON })
    await within(dialog).findByRole("textbox", { name: "名前" })

    fireEvent.click(within(dialog).getByRole("button", { name: "追加する" }))

    expect((await within(dialog).findByRole("alert")).textContent).toBe("架空の断り")
  })

  it("作るのに失敗した行は理由の全文を出し、⋯ の「行を消す」で消える", async () => {
    const { server, rpcReply } = worktreeServer()
    server.creations = [FAILED_CREATION]
    renderSessionSidebar([fakeSessionOverview(1)], { rpcReply })
    await screen.findByText(FAILED_CREATION.state.message)

    fireEvent.click(openedMenuItem(2, "行を消す"))

    await waitFor(() => {
      expect(screen.queryByText(FAILED_CREATION.state.message)).toBeNull()
    })
  })

  it("ダイアログを開いているあいだは、サイドバーのキーを読まない", async () => {
    const { selected } = renderSessionSidebar([fakeSessionOverview(1), permissionOverview(2)], {
      rpcReply: worktreeServer().rpcReply,
    })
    fireEvent.click(await screen.findByRole("button", { name: WORKTREE_BUTTON }))
    await screen.findByRole("textbox", { name: "名前" })

    fireEvent.keyDown(document.body, { code: "KeyA", ctrlKey: true, altKey: true })

    expect(selected).toEqual([])
  })
})

/**
 * プロジェクトの操作に答える代役。`projects` は一覧に並ぶプロジェクトのパスで、加える頼みが受けられると増え、外すと減る。
 * `refusal` があれば、加える頼みを断る。
 */
function projectServer(
  projects: readonly string[],
  {
    refusal,
    recent = [],
    folder = { kind: "cancelled" },
  }: {
    readonly refusal?: string
    readonly recent?: readonly string[]
    /** フォルダを選ぶダイアログの結果。 */
    readonly folder?: ChooseProjectFolderReply
  } = {},
) {
  const server: { projects: readonly string[] } = { projects }
  return (call: RpcCall): RpcStubReply => {
    const path = projectRequestSchema.safeParse(call.input).data?.path ?? ""
    switch (call.procedure) {
      case "worktree/addProject":
        if (refusal !== undefined) {
          return rpcOutput({ kind: "refused", reason: refusal })
        }
        server.projects = [...server.projects, path]
        return rpcOutput({ kind: "added", path })
      case "worktree/removeProject":
        server.projects = server.projects.filter((project) => project !== path)
        return rpcOutput({ kind: "removed" })
      case "worktree/chooseProjectFolder":
        return rpcOutput(folder)
      case "worktree/recentProjects":
        return rpcOutput(recent.map((project) => ({ name: "架空の外したもの", path: project })))
      case "worktree/states":
        return rpcOutput([])
      default:
        return rpcOutput({
          home: "/架空",
          repositories: server.projects.map((project) => ({
            name: project.split("/").at(-1),
            path: project,
            worktrees: [{ path: project, branch: "main", removable: false }],
            lanesReadable: true,
            creations: [],
          })),
          placements: [],
        })
    }
  }
}

async function openProjectDialog(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole("button", { name: "プロジェクトを開く" }))
  return screen.getByRole("dialog", { name: "プロジェクトを開く" })
}

describe("SessionSidebar のプロジェクト", () => {
  it("パスを入力して加えると、閉じて本体の「始める」へフォーカスを移し、まだ始めない", async () => {
    const { sent } = renderSessionSidebar([], { rpcReply: projectServer([]) })
    await screen.findByText("プロジェクトがまだ無い。「＋ プロジェクト」から開く。")
    const dialog = await openProjectDialog()
    const input = within(dialog).getByRole("textbox", { name: "場所" })

    fireEvent.change(input, { target: { value: "/架空/追加先" } })
    fireEvent.keyDown(input, { key: "Enter" })

    const start = await screen.findByRole("button", { name: "本体でセッションを始める" })
    await waitFor(() => {
      expect(document.activeElement).toBe(start)
    })
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(sent).toEqual([])
  })

  it("断られたら、開いたまま理由を出して入力した値を残す", async () => {
    renderSessionSidebar([], {
      rpcReply: projectServer([], { refusal: "そのディレクトリは無い" }),
    })
    const dialog = await openProjectDialog()
    const input = within(dialog).getByRole<HTMLInputElement>("textbox", { name: "場所" })

    fireEvent.change(input, { target: { value: "/架空/無い場所" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "開く" }))

    expect((await within(dialog).findByRole("alert")).textContent).toBe("そのディレクトリは無い")
    expect(input.value).toBe("/架空/無い場所")
    expect(document.activeElement).toBe(input)
  })

  it("最近のプロジェクトを押すと、パスが欄に入る", async () => {
    renderSessionSidebar([], {
      rpcReply: projectServer([], { recent: ["/架空/外したもの"] }),
    })
    const dialog = await openProjectDialog()
    const recent = await within(dialog).findByRole("group", { name: "最近のプロジェクト" })

    fireEvent.click(within(recent).getByRole("button", { name: "架空の外したもの ~/外したもの" }))

    expect(within(dialog).getByRole<HTMLInputElement>("textbox", { name: "場所" }).value).toBe(
      "/架空/外したもの",
    )
  })

  it("フォルダを選ぶと、パスを欄に入れてフォーカスを移し、「開く」までは加えない", async () => {
    const sidebar = renderSessionSidebar([], {
      rpcReply: projectServer([], { folder: { kind: "chosen", path: "/架空/選んだ先" } }),
    })
    const dialog = await openProjectDialog()
    const input = within(dialog).getByRole<HTMLInputElement>("textbox", { name: "場所" })

    fireEvent.click(within(dialog).getByRole("button", { name: "フォルダを選ぶ…" }))

    await waitFor(() => {
      expect(input.value).toBe("/架空/選んだ先")
    })
    expect(document.activeElement).toBe(input)
    expect(callCountOf(sidebar, "worktree/addProject")).toBe(0)

    fireEvent.click(within(dialog).getByRole("button", { name: "開く" }))

    expect(await screen.findByRole("button", { name: "本体でセッションを始める" })).toBeTruthy()
  })

  it.each([
    { title: "取り消すと、何も出さない", folder: { kind: "cancelled" }, alerts: [] },
    {
      title: "開けなければ、理由を欄の下に出す",
      folder: { kind: "unavailable", reason: "架空の開けない理由" },
      alerts: ["架空の開けない理由"],
    },
  ] satisfies readonly {
    title: string
    folder: ChooseProjectFolderReply
    alerts: readonly string[]
  }[])("フォルダの選択を$title。入力した値は残る", async ({ folder, alerts }) => {
    renderSessionSidebar([], { rpcReply: projectServer([], { folder }) })
    const dialog = await openProjectDialog()
    const input = within(dialog).getByRole<HTMLInputElement>("textbox", { name: "場所" })
    fireEvent.change(input, { target: { value: "/架空/手で入力" } })
    const button = within(dialog).getByRole("button", { name: "フォルダを選ぶ…" })

    fireEvent.click(button)
    expect(button.getAttribute("aria-disabled")).toBe("true")

    await waitFor(() => {
      expect(button.getAttribute("aria-disabled")).not.toBe("true")
    })
    expect(
      within(dialog)
        .queryAllByRole("alert")
        .map((alert) => alert.textContent),
    ).toEqual(alerts)
    expect(input.value).toBe("/架空/手で入力")
  })

  it("「⋯」の「一覧から外す」は、セッションの無いプロジェクトを外し、あれば押せない", async () => {
    const sidebar = renderSessionSidebar([fakeSessionOverview(1, { cwd: "/架空/作業中" })], {
      rpcReply: projectServer(["/架空/作業中", "/架空/空き"]),
    })
    const openMenu = async (project: string): Promise<HTMLElement> => {
      const trigger = await screen.findByRole("button", { name: `${project}の操作` })
      fireEvent.click(trigger)
      const menu = document.getElementById(trigger.getAttribute("aria-controls") ?? "")
      if (menu === null) {
        throw new Error("⋯ の一覧が無い")
      }
      return within(menu).getByRole("menuitem", { name: /一覧から外す/u })
    }

    const busy = await openMenu("作業中")
    expect(busy.getAttribute("aria-disabled")).toBe("true")
    expect(busy.textContent).toContain("セッションが 1 件ある")
    fireEvent.click(await openMenu("空き"))

    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "空き" })).toBeNull()
    })
    expect(callCountOf(sidebar, "worktree/removeProject")).toBe(1)
  })
})

const INSPECTION = {
  checks: [
    { mark: "ok", label: "セッション", detail: "なし" },
    { mark: "ng", label: "未コミットの変更", detail: "1 ファイル（直下 1）→ 捨てる" },
  ],
  alert: "未コミットの変更 1 ファイルは戻せない。残すなら先にコミットする。",
  blocked: false,
  submitLabel: "変更を捨てて削除",
  seen: { uncommittedDigest: "架空のダイジェスト", uncommittedCount: 1, sessions: [] },
} satisfies WorktreeInspection

describe("SessionSidebar の作業ツリーの削除", () => {
  /** 作業-2 の行の ⋯ から削除のダイアログを開いた画面。 */
  async function openRemoval(replies: {
    readonly inspect: InspectWorktreeReply
    readonly remove?: RemoveWorktreeReply
  }) {
    const sidebar = renderSessionSidebar([fakeSessionOverview(1)], {
      rpcReply: (call) => {
        switch (call.procedure) {
          case "worktree/inspect":
            return rpcOutput(replies.inspect)
          case "worktree/remove":
            return replies.remove === undefined ? { kind: "pending" } : rpcOutput(replies.remove)
          default:
            return worktreeReply({ 1: "/架空/本体" })(call)
        }
      },
    })
    await screen.findByRole("region", { name: "架空のリポジトリ" })
    fireEvent.click(openedMenuItem(1, "作業ツリーを削除…"))
    return { sidebar, dialog: screen.getByRole("dialog", { name: "作業ツリー 作業-2 を削除" }) }
  }
  const buttonIn = (dialog: HTMLElement, name: string) =>
    within(dialog).findByRole("button", { name })
  const isDisabled = (button: HTMLElement) => button.getAttribute("aria-disabled") === "true"

  it("検査の表と注意を出し、押すと見せた検査を添えて消し、一覧を読み直して閉じる", async () => {
    const { sidebar, dialog } = await openRemoval({
      inspect: { kind: "inspected", inspection: INSPECTION },
      remove: { kind: "removed" },
    })
    expect(dialog.textContent).toContain("~/作業-2")
    expect(within(dialog).getByRole("listitem").textContent).toContain("検査している…")
    expect(isDisabled(await buttonIn(dialog, "削除"))).toBe(true)

    const submit = await buttonIn(dialog, "変更を捨てて削除")
    expect(within(dialog).getAllByRole("listitem")[1]?.textContent).toContain(
      "1 ファイル（直下 1）→ 捨てる",
    )
    expect(within(dialog).getByRole("alert").textContent).toBe(INSPECTION.alert)
    fireEvent.click(submit)

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(
      sidebar.rpcCalls().find(({ procedure }) => procedure === "worktree/remove")?.input,
    ).toEqual({ path: "/架空/作業-2", discard: true, seen: INSPECTION.seen })
    await waitFor(() => {
      expect(callCountOf(sidebar, "worktree/list")).toBe(2)
    })
    expect(useComposerFocus.getState().signal).toBe(1)
  })

  it("消さなかったら、理由と検査し直した結果に替える", async () => {
    const { dialog } = await openRemoval({
      inspect: { kind: "inspected", inspection: INSPECTION },
      remove: {
        kind: "kept",
        reason: "架空の理由で消さなかった",
        inspection: { ...INSPECTION, submitLabel: "セッションを閉じ、変更を捨てて削除" },
      },
    })

    fireEvent.click(await buttonIn(dialog, "変更を捨てて削除"))

    expect(isDisabled(await buttonIn(dialog, "セッションを閉じ、変更を捨てて削除"))).toBe(false)
    expect(within(dialog).getByRole("alert").textContent).toBe("架空の理由で消さなかった")
  })

  it("ブランチを残したら、知らせを出したまま閉じるのを待つ", async () => {
    const { dialog } = await openRemoval({
      inspect: { kind: "inspected", inspection: INSPECTION },
      remove: { kind: "removed", notice: "ブランチ 架空の枝 は残した" },
    })

    fireEvent.click(await buttonIn(dialog, "変更を捨てて削除"))

    expect((await within(dialog).findByText("ブランチ 架空の枝 は残した")).role).toBe("status")
    expect(dialog.getAttribute("aria-label")).toBe("作業ツリー 作業-2 を消した")
    fireEvent.click(await buttonIn(dialog, "閉じる"))
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it.each([
    {
      name: "消さない検査",
      inspect: {
        kind: "inspected",
        inspection: { ...INSPECTION, blocked: true, alert: "架空の消さない理由" },
      },
      submit: "変更を捨てて削除",
    },
    {
      name: "検査するまでもない断り",
      inspect: { kind: "refused", reason: "架空の消さない理由" },
      submit: "削除",
    },
  ] satisfies readonly {
    readonly name: string
    readonly inspect: InspectWorktreeReply
    readonly submit: string
  }[])("$name では、理由を出して押せなくする", async ({ inspect, submit }) => {
    const { dialog } = await openRemoval({ inspect })

    expect((await within(dialog).findByRole("alert")).textContent).toBe("架空の消さない理由")
    expect(isDisabled(await buttonIn(dialog, submit))).toBe(true)
  })

  it("消しているあいだは、「キャンセル」も Escape も効かない", async () => {
    const { dialog } = await openRemoval({
      inspect: { kind: "inspected", inspection: INSPECTION },
    })

    fireEvent.click(await buttonIn(dialog, "変更を捨てて削除"))

    await within(dialog).findByText("消している…")
    expect(isDisabled(await buttonIn(dialog, "キャンセル"))).toBe(true)
    fireEvent.keyDown(document, { key: "Escape" })
    expect(screen.queryByRole("dialog")).not.toBeNull()
  })

  it("消せる作業ツリーのセッションの行だけが、「閉じる」のあとに削除を持つ", async () => {
    renderSessionSidebar([fakeSessionOverview(1), fakeSessionOverview(2)], {
      rpcReply: worktreeReply({ 1: "/架空/本体", 2: "/架空/作業-2" }),
    })
    await screen.findByRole("region", { name: "架空のリポジトリ" })

    const itemsAt = (index: number): readonly (string | null)[] =>
      within(menuOf(openedCloseItem(index)))
        .getAllByRole("menuitem")
        .map(({ textContent }) => textContent)
    expect(itemsAt(0)).toEqual(["閉じる"])
    expect(itemsAt(1)).toEqual(["閉じる", "セッションを閉じて作業ツリーを削除…"])
  })
})

/** 項目を持つ一覧。 */
function menuOf(item: HTMLElement): HTMLElement {
  const menu = item.closest<HTMLElement>('[role="menu"]')
  if (menu === null) {
    throw new Error("項目を持つ一覧が無い")
  }
  return menu
}

describe("SessionSidebar の畳む・開く", () => {
  const overviews = [fakeSessionOverview(1), permissionOverview(2), permissionOverview(3)]

  const foldButton = (): HTMLElement | null =>
    screen.queryByRole("button", { name: "セッションの一覧を畳む" })

  it("畳むと顔の列が残り、帯には開くボタンを出さず、列の開くボタンで元の並びに戻る", () => {
    renderSessionSidebar(overviews)
    render(<SessionSidebarOpener />)

    fireEvent.click(foldButton() ?? document.body)
    expect(screen.getByRole("button", { name: "若葉の間（答え待ち）" })).toBeTruthy()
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

describe("SessionSidebar のドック", () => {
  const dockOverviews = [fakeSessionOverview(3), fakeSessionOverview(1), permissionOverview(2)]
  const dockFaces = (): readonly HTMLElement[] =>
    within(screen.getByRole("complementary", { name: "セッション" }))
      .getAllByRole("listitem")
      .map((item) => within(item).getByRole("button"))
  const drawer = (): HTMLElement | null => screen.queryByRole("dialog", { name: "セッション" })

  it("並べると本文の列が狭くなる幅では、行の代わりに顔を行の順に並べ、押した顔の件を選ぶ", () => {
    const { selected } = renderSessionSidebar(dockOverviews, { viewportWidth: 1440 })

    expect(dockFaces().map((face) => face.getAttribute("aria-label"))).toEqual([
      "菜の花の間",
      "空色の間",
      "若葉の間（答え待ち）",
    ])
    expect(dockFaces().map((face) => face.getAttribute("aria-pressed"))).toEqual([
      "false",
      "true",
      "false",
    ])
    expect(screen.queryByText("作業ツリー-1")).toBeNull()

    fireEvent.click(dockFaces()[2] ?? document.body)

    expect(selected).toEqual([2])
  })

  it("開くボタンで行の全体を重ねて開き、行を押すと選んで閉じる", () => {
    const { selected } = renderSessionSidebar(dockOverviews, { viewportWidth: 1440 })

    fireEvent.click(screen.getByRole("button", { name: "セッションの一覧を開く" }))
    const [firstRow] = within(drawer() ?? document.body).getAllByRole("listitem")
    expect(firstRow?.textContent).toContain("作業ツリー-3")
    fireEvent.click(within(firstRow ?? document.body).getAllByRole("button")[0] ?? document.body)

    expect(selected).toEqual([3])
    expect(drawer()).toBeNull()
  })

  it("⌥ の2度押しで重ねた全体を開閉する", () => {
    renderSessionSidebar(dockOverviews, { viewportWidth: 1440 })
    const tapOptionTwice = (): void => {
      fireEvent.keyDown(document.body, { code: "AltLeft" })
      fireEvent.keyDown(document.body, { code: "AltLeft" })
    }

    tapOptionTwice()
    expect(drawer()?.textContent).toContain("作業ツリー-1")

    tapOptionTwice()
    expect(drawer()).toBeNull()
  })

  it("顔の列はプロジェクトごとに分け、プロジェクトの名前を付ける", async () => {
    renderSessionSidebar(dockOverviews, {
      viewportWidth: 1440,
      rpcReply: worktreeReply({ 1: "/架空/本体", 2: "/架空/作業-2", 3: "/架空/本体" }),
    })

    const project = await screen.findByRole("list", { name: "架空のリポジトリ" })

    expect(within(project).getAllByRole("listitem")).toHaveLength(3)
  })

  it("「＋」はプロジェクトごとの始める場所を並べ、全体を開かずに始める", async () => {
    const { sent } = renderSessionSidebar(dockOverviews, {
      viewportWidth: 1440,
      rpcReply: worktreeReply({ 1: "/架空/本体", 2: "/架空/作業-2", 3: "/架空/本体" }),
      reply: () => Promise.resolve(4),
    })
    await screen.findByRole("list", { name: "架空のリポジトリ" })

    const menu = openedMenu("セッションを追加")
    expect(within(menu).getByRole("menuitem", { name: "プロジェクトを開く…" })).toBeTruthy()
    fireEvent.click(within(menu).getByRole("menuitem", { name: /作業-2/u }))

    await waitFor(() => {
      expect(sent).toEqual([
        { procedure: "sessionRegistry.add", slot: undefined, input: { cwd: "/架空/作業-2" } },
      ])
    })
    expect(drawer()).toBeNull()
  })

  it("「＋」の「プロジェクトを開く…」は、全体を開かずにダイアログを開く", () => {
    renderSessionSidebar(dockOverviews, { viewportWidth: 1440 })

    const menu = openedMenu("セッションを追加")
    fireEvent.click(within(menu).getByRole("menuitem", { name: "プロジェクトを開く…" }))

    expect(screen.getByRole("dialog", { name: "プロジェクトを開く" })).toBeTruthy()
    expect(drawer()).toBeNull()
  })

  it("「＋」から始めるのを断られたら、全体を開いて理由を出す", async () => {
    const reason = FRAME_ERROR_REASON.sessionAddWorktreeBusy
    renderSessionSidebar(dockOverviews, {
      viewportWidth: 1440,
      rpcReply: worktreeReply({ 1: "/架空/本体", 2: "/架空/作業-2", 3: "/架空/本体" }),
      reply: () =>
        Promise.reject(new ORPCError("REFUSED", { defined: true, status: 400, data: { reason } })),
    })
    await screen.findByRole("list", { name: "架空のリポジトリ" })

    const menu = openedMenu("セッションを追加")
    fireEvent.click(within(menu).getByRole("menuitem", { name: /作業-2/u }))

    expect((await screen.findByRole("alert")).textContent).toBe(reason)
    expect(drawer()).not.toBeNull()
  })

  it("「＋」の応答を待つあいだに全体を開いても、断られたときに閉じない", async () => {
    const reason = FRAME_ERROR_REASON.sessionAddWorktreeBusy
    const pending = Promise.withResolvers<never>()
    renderSessionSidebar(dockOverviews, {
      viewportWidth: 1440,
      rpcReply: worktreeReply({ 1: "/架空/本体", 2: "/架空/作業-2", 3: "/架空/本体" }),
      reply: () => pending.promise,
    })
    await screen.findByRole("list", { name: "架空のリポジトリ" })

    const menu = openedMenu("セッションを追加")
    fireEvent.click(within(menu).getByRole("menuitem", { name: /作業-2/u }))
    fireEvent.click(screen.getByRole("button", { name: "セッションの一覧を開く" }))
    pending.reject(new ORPCError("REFUSED", { defined: true, status: 400, data: { reason } }))

    expect((await screen.findByRole("alert")).textContent).toBe(reason)
    expect(drawer()).not.toBeNull()
  })
})
