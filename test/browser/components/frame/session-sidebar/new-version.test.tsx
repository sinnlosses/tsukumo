import { screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { fakeSessionOverview } from "../../../../fixture/session-overview.ts"
import { rpcError, rpcOutput, type RpcStubReply } from "../../../rpc-fetch-stub.ts"
import { renderSessionSidebar } from "../../../session-sidebar-harness.tsx"

const NEW_VERSION = "新しい版がある"

function renderWithVersion(version: RpcStubReply) {
  return renderSessionSidebar([fakeSessionOverview(1)], {
    rpcReply: ({ procedure }) =>
      procedure === "worktree/hasNewVersion" ? version : { kind: "pending" },
  })
}

describe("SessionSidebar の「新しい版」", () => {
  it("サーバのチェックアウトが先へ進んでいれば下端に出す", async () => {
    renderWithVersion(rpcOutput(true))

    expect(await screen.findByText(NEW_VERSION)).not.toBeNull()
  })

  it.each([
    ["進んでいない", rpcOutput(false)],
    ["読めない", rpcError(500)],
  ])("%s ときは出さない", async (_name, version) => {
    const { rpcCalls } = renderWithVersion(version)

    await expect
      .poll(() => rpcCalls().some(({ procedure }) => procedure === "worktree/hasNewVersion"))
      .toBe(true)
    expect(screen.queryByText(NEW_VERSION)).toBeNull()
  })
})
