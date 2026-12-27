import { act, fireEvent, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { useSession } from "../../../../../src/browser/stores/session.ts"
import type { SessionOverview } from "../../../../../src/shared/session/session-overview.ts"
import { fakeSessionOverview } from "../../../../fixture/session-overview.ts"
import { rpcOutput } from "../../../rpc-fetch-stub.ts"
import { permissionOverview, renderSessionSidebar } from "../../../session-sidebar-harness.tsx"

const RESTART_NAME = "起こし直す"
const RESTART_SENT = [{ procedure: "sessionRegistry.restartServer" }]

/** 新しい版があると答えるサーバに繋がった画面。`reply` は起こし直しの答え。 */
async function renderWithNewVersion(
  overviews: readonly SessionOverview[],
  reply: () => Promise<unknown> = () => new Promise(() => {}),
) {
  const rendered = renderSessionSidebar(overviews, {
    reply,
    rpcReply: ({ procedure }) =>
      procedure === "worktree/hasNewVersion" ? rpcOutput(true) : { kind: "pending" },
  })
  await screen.findByRole("button", { name: RESTART_NAME })
  return rendered
}

function restartButton(): HTMLElement {
  return screen.getByRole("button", { name: RESTART_NAME })
}

function setConnection(status: "open" | "closed"): void {
  act(() => {
    useSession.getState().setConnection(status)
  })
}

describe("SessionSidebar の「起こし直す」", () => {
  it("途切れるセッションが無ければ、確認を挟まずに頼む", async () => {
    const { sent } = await renderWithNewVersion([fakeSessionOverview(1, { status: "done" })])

    fireEvent.click(restartButton())

    expect(screen.queryByRole("dialog")).toBeNull()
    expect(sent).toMatchObject(RESTART_SENT)
    expect(restartButton().getAttribute("aria-disabled")).toBe("true")
  })

  it("途切れるセッションがあれば件数を言う確認を挟み、キャンセルすると何も送らない", async () => {
    const { sent } = await renderWithNewVersion([
      fakeSessionOverview(1, { status: "working" }),
      permissionOverview(2),
    ])
    const openDialog = (): HTMLElement => {
      fireEvent.click(restartButton())
      return screen.getByRole("dialog", { name: "tsukumo を起こし直す" })
    }

    const cancelled = openDialog()
    expect(cancelled.textContent).toContain("作業中 1 件・答え待ち 1 件")
    fireEvent.click(within(cancelled).getByRole("button", { name: "キャンセル" }))
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(sent).toEqual([])

    fireEvent.click(within(openDialog()).getByRole("button", { name: RESTART_NAME }))
    expect(sent).toMatchObject(RESTART_SENT)
  })

  it("引き継げなければ理由を出し、もう一度押せる", async () => {
    await renderWithNewVersion([fakeSessionOverview(1)], () =>
      Promise.resolve({ reason: "架空の組み立ての失敗" }),
    )

    fireEvent.click(restartButton())

    expect((await screen.findByRole("alert")).textContent).toContain("架空の組み立ての失敗")
    expect(restartButton().getAttribute("aria-disabled")).not.toBe("true")
  })

  it("答えずに接続が切れたら引き継ぎの途中として待ち、繋がり直したら「新しい版」を読み直す", async () => {
    const answer = Promise.withResolvers<unknown>()
    const { rpcCalls } = await renderWithNewVersion([fakeSessionOverview(1)], () => answer.promise)
    const versionReads = (): number =>
      rpcCalls().filter(({ procedure }) => procedure === "worktree/hasNewVersion").length
    fireEvent.click(restartButton())
    const before = versionReads()

    setConnection("closed")
    await act(async () => {
      answer.reject(new Error("架空の切断"))
      await answer.promise.catch(() => {})
    })
    expect(restartButton().getAttribute("aria-busy")).toBe("true")
    expect(screen.queryByRole("alert")).toBeNull()

    setConnection("open")
    expect(restartButton().getAttribute("aria-busy")).not.toBe("true")
    await expect.poll(versionReads).toBe(before + 1)
  })
})
