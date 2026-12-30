import { ORPCError } from "@orpc/client"
import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { FRAME_ERROR_REASON } from "../../../../../../src/shared/frame-error-reason.ts"
import { fakeSessionOverview } from "../../../../../fixture/session-overview.ts"
import {
  openedMenu,
  permissionOverview,
  renderSessionSidebar,
  worktreeReply,
} from "../../../../session-sidebar-harness.tsx"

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
