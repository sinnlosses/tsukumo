import type { QueryClient } from "@tanstack/react-query"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import type { ReactElement, ReactNode } from "react"
import { afterEach, describe, expect, it } from "vitest"

import { useAchievement } from "../../../../../../src/browser/components/page/achievement/hooks/use-achievement.ts"
import type { DailyAchievement } from "../../../../../../src/shared/achievement/achievement.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../src/shared/session/session-state.ts"
import { characterInfo, characterPackName } from "../../../../../fixture/character.ts"
import { dateKey } from "../../../../../fixture/date-key.ts"
import { createTestQueryClient, queryClientWrapper } from "../../../../query-client.tsx"
import {
  rpcError,
  rpcOutput,
  stubRpcFetch,
  type RpcFetchStub,
  type RpcStubReply,
} from "../../../../rpc-fetch-stub.ts"
import { type CommandSpy, putSession, stateWith } from "../../../../session-store.ts"

/** 日記の無い今日の誘い（日記の区画の吹き出し）の判定だけを測る。 */

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  cleanup()
  window.location.hash = ""
  fetchStub?.restore()
  fetchStub = undefined
})

function achievementWrapper(
  client: QueryClient,
  state: SessionState = INITIAL_SESSION_STATE,
  spy: CommandSpy = () => {},
): (props: { children: ReactNode }) => ReactElement {
  putSession(state, spy)
  return queryClientWrapper(client)
}

const TODAY: DailyAchievement = {
  kind: "known",
  date: dateKey("2026-09-24"),
  today: dateKey("2026-09-24"),
  doneTasks: [{ id: "T-1", summary: "架空のタスク" }],
  graduations: [],
  milestones: [],
  diary: { kind: "none" },
}

const CHARACTER_STATE = stateWith({
  character: characterInfo({
    pack: characterPackName("fixture-pack"),
    name: "架空のいまの名前",
    expressions: [],
  }),
})

async function bubbleOf(
  reply: () => RpcStubReply,
  state: SessionState = CHARACTER_STATE,
  spy: CommandSpy = () => {},
): Promise<ReturnType<typeof renderHook<ReturnType<typeof useAchievement>, unknown>>> {
  fetchStub = stubRpcFetch(reply)
  const rendered = renderHook(() => useAchievement(), {
    wrapper: achievementWrapper(createTestQueryClient(), state, spy),
  })
  await waitFor(() => {
    expect(rendered.result.current.view.kind).not.toBe("loading")
  })
  return rendered
}

function bubbleKind(result: { current: ReturnType<typeof useAchievement> }): unknown {
  const section = result.current.diarySection
  return section.kind === "shown" ? section.bubble : section
}

describe("useAchievement（日記の無い今日の誘い）", () => {
  it("成果があって日記の無い今日は、名前を差し込んだ2行の誘いになる", async () => {
    const { result } = await bubbleOf(() => rpcOutput(TODAY))
    expect(bubbleKind(result)).toEqual({
      kind: "nudge",
      lines: [
        "今日のページは、まだ白紙です。",
        "架空のいまの名前と振り返ると、ここに今日の日記が書かれます。",
      ],
    })
  })

  it.each([
    ["過去の日は今の文のまま", { date: dateKey("2026-09-23") }, "まだこの日の日記は無い。"],
    ["成果の無い今日は誘わない", { doneTasks: [] }, "この日に終えたタスクは無い。"],
  ] satisfies readonly (readonly [string, Partial<DailyAchievement>, string])[])(
    "%s",
    async (_name, override, note) => {
      const { result } = await bubbleOf(() => rpcOutput({ ...TODAY, ...override }))
      expect(bubbleKind(result)).toEqual({ kind: "notes", notes: [note] })
    },
  )

  it.each([
    ["日記が読めない今日は誘わず、読めないことを出す", {}],
    ["日記が読めない過去の日も、読めないことを出す", { date: dateKey("2026-09-23") }],
  ] satisfies readonly (readonly [string, Partial<DailyAchievement>])[])(
    "%s",
    async (_name, override) => {
      const { result } = await bubbleOf(() =>
        rpcOutput({ ...TODAY, ...override, diary: { kind: "unreadable" } }),
      )
      expect(bubbleKind(result)).toEqual({ kind: "unreadable" })
    },
  )

  it("成果が読めないときは failed のまま", async () => {
    const { result } = await bubbleOf(() => rpcError(503, "UNAVAILABLE"))
    expect(bubbleKind(result)).toEqual({ kind: "failed" })
  })

  it("今日の日記を書いている最中は誘わない", async () => {
    const { result } = await bubbleOf(
      () => rpcOutput(TODAY),
      stateWith({
        diaryWriting: { kind: "writing", date: dateKey("2026-09-24"), startedAt: 0, stage: "read" },
      }),
    )
    expect(bubbleKind(result)).toEqual({ kind: "notes", notes: [] })
  })

  it("誘いの下のボタンは、今の振り返りと同じく日付を送る", async () => {
    const sent: unknown[] = []
    const { result } = await bubbleOf(
      () => rpcOutput(TODAY),
      CHARACTER_STATE,
      (command) => sent.push(command),
    )
    act(() => {
      result.current.review.onReview()
    })
    expect(sent).toEqual([{ procedure: "session.reflectAchievement", date: "2026-09-24" }])
  })
})
