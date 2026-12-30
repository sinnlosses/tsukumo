import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { useComposerFocus } from "../../../../../../src/browser/stores/composer-focus.ts"
import type {
  InspectWorktreeReply,
  RemoveWorktreeReply,
  WorktreeInspection,
} from "../../../../../../src/shared/worktree/worktree-removal.ts"
import { fakeSessionOverview } from "../../../../../fixture/session-overview.ts"
import { rpcOutput } from "../../../../rpc-fetch-stub.ts"
import {
  callCountOf,
  openedCloseItem,
  openedMenuItem,
  renderSessionSidebar,
  worktreeReply,
} from "../../../../session-sidebar-harness.tsx"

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
