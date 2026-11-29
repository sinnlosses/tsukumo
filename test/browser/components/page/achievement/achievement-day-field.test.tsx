import { cleanup, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { Achievement } from "../../../../../src/browser/components/page/achievement/achievement.tsx"
import type { DailyAchievement } from "../../../../../src/shared/achievement/achievement.ts"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { characterPackName } from "../../../../fixture/character.ts"
import { dateKey } from "../../../../fixture/date-key.ts"
import { createTestQueryClient, queryClientWrapper } from "../../../query-client.tsx"
import { rpcError, rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../../rpc-fetch-stub.ts"
import { putSession } from "../../../session-store.ts"

/** 成果の画面でできるようになったことの行を押すと、その日の見開きがその行に印を付けて開くことだけを測る。日記は架空。 */

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  cleanup()
  window.location.hash = ""
  fetchStub?.restore()
  fetchStub = undefined
})

const DAY: DailyAchievement = {
  kind: "known",
  date: dateKey("2026-09-24"),
  today: dateKey("2026-09-24"),
  doneTasks: [
    { id: "架空-1", summary: "架空の題1" },
    { id: "架空-2", summary: "架空の題2" },
  ],
  graduations: [],
  milestones: [],
  diary: {
    kind: "written",
    diary: {
      version: 1,
      date: dateKey("2026-09-24"),
      dayName: "架空の日",
      abilities: [
        { taskId: "架空-1", text: "架空のできること1", summary: "架空の題1" },
        { taskId: "架空-2", text: "架空のできること2", summary: "架空の題2" },
      ],
      paragraphs: [
        {
          writtenAt: "2026-09-24T21:40:00+09:00",
          body: "架空の本文。",
          expression: "proud",
          writer: { pack: characterPackName("fixture"), name: "架空の名前" },
        },
      ],
      bookmark: { kind: "none" },
    },
  },
}

describe("Achievement（できるようになったことの行から見開きへ）", () => {
  it("行を押すと、その日の見開きが開き、押した行に data-focused が付く", async () => {
    fetchStub = stubRpcFetch((call) =>
      call.procedure === "achievement/day" ? rpcOutput(DAY) : rpcError(503, "UNAVAILABLE"),
    )
    putSession(INITIAL_SESSION_STATE, () => {})
    window.location.hash = "#achievement"
    const Wrapper = queryClientWrapper(createTestQueryClient())
    render(
      <Wrapper>
        <Achievement />
      </Wrapper>,
    )

    const row = await screen.findByRole("button", { name: /架空のできること2/ })
    row.click()

    const dialog = await screen.findByRole("dialog")
    await waitFor(() => {
      expect(within(dialog).getByRole("region", { name: "できるようになったこと" })).toBeDefined()
    })
    const rows = within(within(dialog).getByRole("region", { name: "できるようになったこと" }))
      .getAllByRole("listitem")
      .map((item) => [item.textContent?.includes("架空-2"), item.dataset["focused"]])
    expect(rows).toEqual([
      [false, "false"],
      [true, "true"],
    ])
  })
})
