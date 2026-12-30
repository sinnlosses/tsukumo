import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import {
  type ChooseProjectFolderReply,
  projectRequestSchema,
} from "../../../../../src/shared/worktree/project.ts"
import { fakeSessionOverview } from "../../../../fixture/session-overview.ts"
import { type RpcCall, rpcOutput, type RpcStubReply } from "../../../rpc-fetch-stub.ts"
import { callCountOf, renderSessionSidebar } from "../../../session-sidebar-harness.tsx"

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
    await screen.findByText("プロジェクトがまだ無い。上のフォルダのボタンから開く。")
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
