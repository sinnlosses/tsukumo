import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import {
  useDiaryBook,
  type DiaryBookModel,
} from "../../../../../../src/browser/components/page/achievement/hooks/use-diary-book.ts"
import type { DailyAchievement } from "../../../../../../src/shared/achievement/achievement.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../src/shared/session/session-state.ts"
import { dateKey } from "../../../../../fixture/date-key.ts"
import { createTestQueryClient, queryClientWrapper } from "../../../../query-client.tsx"
import {
  rpcError,
  rpcOutput,
  stubRpcFetch,
  type RpcFetchStub,
  type RpcStubReply,
} from "../../../../rpc-fetch-stub.ts"
import { putSession } from "../../../../session-store.ts"

/** 目次の行へ「この日の名前」が載る経路を測る。名前は架空。 */

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  cleanup()
  fetchStub?.restore()
  fetchStub = undefined
})

const D21 = dateKey("2026-09-21")
const D20 = dateKey("2026-09-20")
const D19 = dateKey("2026-09-19")

const DAY: DailyAchievement = {
  kind: "known",
  date: D21,
  today: dateKey("2026-09-24"),
  doneTasks: [],
  graduations: [],
  milestones: [],
  diary: { kind: "none" },
}

function render(index: () => RpcStubReply) {
  fetchStub = stubRpcFetch((call) =>
    call.procedure === "achievement/diaryIndex" ? index() : rpcOutput(DAY),
  )
  putSession(INITIAL_SESSION_STATE, () => {})
  return renderHook(
    () =>
      useDiaryBook({
        calendar: {
          kind: "known",
          today: dateKey("2026-09-24"),
          days: [],
          diaryDates: [D21, D20, D19],
          cells: [],
          rangeLabel: "",
        },
        daySwitch: { kind: "known", date: D21, today: dateKey("2026-09-24") },
        onDateSelected: () => {},
      }),
    { wrapper: queryClientWrapper(createTestQueryClient()) },
  ).result
}

function namesOf(model: DiaryBookModel): readonly (string | undefined)[] {
  return model.toc.months.flatMap((month) => month.days.map((day) => day.name))
}

describe("useDiaryBook の目次の名前", () => {
  it("名前のある日に name が付き、応答に dayName の無い日・載らない日には付かない", async () => {
    const result = render(() => rpcOutput([{ date: D21, dayName: "架空の名前" }, { date: D20 }]))
    act(() => {
      result.current.onOpenFromDiarySection()
    })

    await waitFor(() => {
      expect(namesOf(result.current)).toEqual(["架空の名前", undefined, undefined])
    })
  })

  it("応答が落ちたら、名前の無い行のまま", async () => {
    const result = render(() => rpcError(500))
    act(() => {
      result.current.onOpenFromDiarySection()
    })
    await waitFor(() => {
      expect(result.current.page.kind).toBe("ready")
    })

    expect(namesOf(result.current)).toEqual([undefined, undefined, undefined])
  })

  it("閉じている間は手続きを呼ばない", () => {
    render(() => rpcOutput([]))

    expect(fetchStub?.calls().map((call) => call.procedure)).not.toContain("achievement/diaryIndex")
  })
})
