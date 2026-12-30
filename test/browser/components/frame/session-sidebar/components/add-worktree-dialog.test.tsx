import { ORPCError } from "@orpc/client"
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { describe, expect, it, onTestFinished, vi } from "vitest"

import { FRAME_ERROR_REASON } from "../../../../../../src/shared/frame-error-reason.ts"
import type {
  CreateWorktreeReply,
  CreationChoice,
  WorktreeCreation,
} from "../../../../../../src/shared/worktree/worktree-creation.ts"
import { fakeSessionOverview } from "../../../../../fixture/session-overview.ts"
import { type RpcCall, rpcOutput, type RpcStubReply } from "../../../../rpc-fetch-stub.ts"
import {
  callCountOf,
  openedMenu,
  openedMenuItem,
  openVacantRows,
  permissionOverview,
  putOverviews,
  renderSessionSidebar,
  sidebarRowAt,
  worktreeReply,
} from "../../../../session-sidebar-harness.tsx"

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

describe("SessionSidebar のセッションを始める・作業ツリーを作る", () => {
  it("セッションの無い作業ツリーは「空き n」に畳み、開いて始めると、加わった件が並んでから選ぶ", async () => {
    const { rpcReply } = worktreeServer()
    const { selected, sent } = renderSessionSidebar([fakeSessionOverview(1)], {
      rpcReply,
      reply: () => Promise.resolve(2),
    })
    await screen.findByRole("button", { name: WORKTREE_BUTTON })
    expect(screen.queryByRole("button", { name: "作業-2でセッションを始める" })).toBeNull()

    await openVacantRows()
    fireEvent.click(screen.getByRole("button", { name: "作業-2でセッションを始める" }))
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

    await openVacantRows()
    fireEvent.click(screen.getByRole("button", { name: "作業-2でセッションを始める" }))

    expect((await screen.findByRole("alert")).textContent).toBe(reason)
    expect(sidebarRowAt(1).textContent).toContain(reason)
  })

  it("畳んだ作業ツリーで始めるのを断られたら、理由を見出しの下に出す", async () => {
    const reason = FRAME_ERROR_REASON.sessionAddWorktreeBusy
    renderSessionSidebar([fakeSessionOverview(1)], {
      rpcReply: worktreeServer().rpcReply,
      reply: () =>
        Promise.reject(new ORPCError("REFUSED", { defined: true, status: 400, data: { reason } })),
    })
    await screen.findByRole("button", { name: WORKTREE_BUTTON })

    const menu = openedMenu("架空のリポジトリにセッションを追加")
    fireEvent.click(within(menu).getByRole("menuitem", { name: /作業-2/u }))

    expect((await screen.findByRole("alert")).textContent).toBe(reason)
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

    fireEvent.click(openedMenuItem(1, "行を消す"))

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
