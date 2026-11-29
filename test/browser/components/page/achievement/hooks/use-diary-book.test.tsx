import type { QueryClient } from "@tanstack/react-query"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import type { ReactElement, ReactNode } from "react"
import { afterEach, describe, expect, it } from "vitest"

import type { AchievementCalendarView } from "../../../../../../src/browser/components/page/achievement/hooks/use-achievement-calendar.ts"
import type { AchievementDaySwitch } from "../../../../../../src/browser/components/page/achievement/hooks/use-achievement.ts"
import { requestDiaryBookOpen } from "../../../../../../src/browser/components/page/achievement/hooks/use-diary-book-open-request.ts"
import { useDiaryBook } from "../../../../../../src/browser/components/page/achievement/hooks/use-diary-book.ts"
import type { DailyAchievement } from "../../../../../../src/shared/achievement/achievement.ts"
import type { Diary } from "../../../../../../src/shared/diary/diary.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../src/shared/session/session-state.ts"
import { characterPackName } from "../../../../../fixture/character.ts"
import { dateKey } from "../../../../../fixture/date-key.ts"
import { createTestQueryClient, queryClientWrapper } from "../../../../query-client.tsx"
import {
  rpcOutput,
  stubRpcFetch,
  type RpcCall,
  type RpcFetchStub,
  type RpcStubReply,
} from "../../../../rpc-fetch-stub.ts"
import { type CommandSpy, putSession, stateWith } from "../../../../session-store.ts"

/**
 * 漢数字の純関数と、見開きの開閉・取得・前後の送り・目次・白紙の日の振り返りボタンを測る
 * （別のテストと同じ形）。フィクスチャはすべて手で書いた架空の成果・日記
 */

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  cleanup()
  fetchStub?.restore()
  fetchStub = undefined
})

function stubFetch(reply: (call: RpcCall) => RpcStubReply): void {
  fetchStub = stubRpcFetch((call) =>
    call.procedure === "achievement/diaryIndex" ? rpcOutput([]) : reply(call),
  )
}

function wrapper(
  client: QueryClient,
  state: SessionState = INITIAL_SESSION_STATE,
  spy: CommandSpy = () => {},
): (props: { children: ReactNode }) => ReactElement {
  putSession(state, spy)
  return queryClientWrapper(client)
}

const KNOWN_WRITTEN_DAY: AchievementDaySwitch = {
  kind: "known",
  date: dateKey("2026-09-16"),
  today: dateKey("2026-09-24"),
}
const KNOWN_BLANK_DAY: AchievementDaySwitch = {
  kind: "known",
  date: dateKey("2026-09-23"),
  today: dateKey("2026-09-24"),
}
const UNKNOWN_DAY_SWITCH: AchievementDaySwitch = { kind: "unknown" }

const CALENDAR: AchievementCalendarView = {
  kind: "known",
  today: dateKey("2026-09-24"),
  days: [],
  diaryDates: [
    dateKey("2026-09-24"),
    dateKey("2026-09-16"),
    dateKey("2026-08-30"),
    dateKey("2026-08-20"),
  ],
  cells: [],
  rangeLabel: "",
}

const EMPTY_CALENDAR: AchievementCalendarView = { kind: "loading" }

const WRITTEN_DIARY: Diary = {
  version: 1,
  date: dateKey("2026-09-16"),
  paragraphs: [
    {
      writtenAt: "2026-09-16T21:40:00+09:00",
      body: "架空の日記の本文1。",
      expression: "proud",
      writer: { pack: characterPackName("fixture"), name: "架空の名前" },
    },
    {
      writtenAt: "2026-09-16T22:10:00+09:00",
      body: "架空の日記の本文2（書き足し）。",
      expression: "proud",
      writer: { pack: characterPackName("fixture"), name: "架空の名前" },
    },
  ],
  bookmark: { kind: "placed", taskId: "T-1", summary: "架空のタスク", reason: "架空の理由" },
}

const WRITTEN_DAY: DailyAchievement = {
  kind: "known",
  date: dateKey("2026-09-16"),
  today: dateKey("2026-09-24"),
  doneTasks: [{ id: "T-1", summary: "架空のタスク" }],
  graduations: [{ id: "T-2", summary: "架空の卒業", registeredOn: "2026-09-01", days: 15 }],
  milestones: [{ count: 500, taskId: "T-1" }],
  diary: { kind: "written", diary: WRITTEN_DIARY },
}

const BLANK_DAY: DailyAchievement = {
  kind: "known",
  date: dateKey("2026-09-23"),
  today: dateKey("2026-09-24"),
  doneTasks: [{ id: "T-3", summary: "架空のタスク3" }],
  graduations: [],
  milestones: [],
  diary: { kind: "none" },
}

const EMPTY_BLANK_DAY: DailyAchievement = { ...BLANK_DAY, doneTasks: [] }

describe("useDiaryBook（開閉）", () => {
  it("既定は閉じていて、「日記帳で読む」からはいま見ている日で開く（見ている日を切り替えない）", async () => {
    stubFetch(() => rpcOutput(WRITTEN_DAY))
    const selected: string[] = []
    const { result } = renderHook(
      () =>
        useDiaryBook({
          calendar: CALENDAR,
          daySwitch: KNOWN_WRITTEN_DAY,
          onDateSelected: (date) => selected.push(date),
        }),
      { wrapper: wrapper(createTestQueryClient()) },
    )

    expect(result.current.open).toBe(false)
    expect(result.current.dialogLabel).toBe("つくもの日記帳")

    act(() => {
      result.current.onOpenFromDiarySection()
    })

    expect(result.current.open).toBe(true)
    expect(result.current.openNote).toBe("この日の日記から開きました")
    expect(selected).toEqual([])
    await waitFor(() => {
      expect(result.current.page).toMatchObject({ kind: "ready", date: "2026-09-16" })
    })
  })

  it("見ている日が分からないときは「日記帳で読む」を押しても開かない", () => {
    stubFetch(() => rpcOutput(WRITTEN_DAY))
    const { result } = renderHook(
      () =>
        useDiaryBook({
          calendar: CALENDAR,
          daySwitch: UNKNOWN_DAY_SWITCH,
          onDateSelected: () => {},
        }),
      { wrapper: wrapper(createTestQueryClient()) },
    )

    act(() => {
      result.current.onOpenFromDiarySection()
    })

    expect(result.current.open).toBe(false)
  })

  it("開いたあとに閉じると open が false に戻る", async () => {
    stubFetch(() => rpcOutput(WRITTEN_DAY))
    const { result } = renderHook(
      () =>
        useDiaryBook({
          calendar: CALENDAR,
          daySwitch: KNOWN_WRITTEN_DAY,
          onDateSelected: () => {},
        }),
      { wrapper: wrapper(createTestQueryClient()) },
    )

    act(() => {
      result.current.onOpenFromDiarySection()
    })
    await waitFor(() => {
      expect(result.current.page.kind).toBe("ready")
    })

    act(() => {
      result.current.onClose()
    })
    expect(result.current.open).toBe(false)
  })
})

describe("useDiaryBook（書かれた日）", () => {
  it("段落は書いた順に並び、2つ目以降だけ時刻を持つ", async () => {
    stubFetch(() => rpcOutput(WRITTEN_DAY))
    const { result } = renderHook(
      () =>
        useDiaryBook({
          calendar: CALENDAR,
          daySwitch: KNOWN_WRITTEN_DAY,
          onDateSelected: () => {},
        }),
      { wrapper: wrapper(createTestQueryClient()) },
    )

    act(() => {
      result.current.onOpenFromDiarySection()
    })
    await waitFor(() => {
      expect(result.current.page.kind).toBe("ready")
    })

    const page = result.current.page
    if (page.kind !== "ready" || page.right.kind !== "written") {
      throw new Error("written のはず")
    }
    expect(page.right.paragraphs.map((paragraph) => paragraph.body)).toEqual([
      "架空の日記の本文1。",
      "架空の日記の本文2（書き足し）。",
    ])
    expect(page.right.paragraphs[0]?.timeLabel).toBeUndefined()
    expect(page.right.paragraphs[1]?.timeLabel).toBe("〔22:10〕")
    expect(page.kanjiDate).toBe("九月十六日")
    expect(result.current.dialogLabel).toBe("九月十六日の日記")
    expect(page.weekday).toBe("水曜日")
    expect(page.bookmark).toEqual({
      kind: "placed",
      taskId: "T-1",
      summary: "架空のタスク",
      reason: "架空の理由",
    })
    expect(page.badges).toEqual([
      { kind: "graduation", key: "graduation-T-2", taskId: "T-2" },
      { kind: "milestone", key: "milestone-T-1", countLabel: "五百" },
    ])
  })

  it("しおりが無い日記は bookmark が none になる", async () => {
    const noBookmark: DailyAchievement = {
      ...WRITTEN_DAY,
      diary: {
        kind: "written",
        diary: { ...WRITTEN_DIARY, bookmark: { kind: "none" } },
      },
    }
    stubFetch(() => rpcOutput(noBookmark))
    const { result } = renderHook(
      () =>
        useDiaryBook({
          calendar: CALENDAR,
          daySwitch: KNOWN_WRITTEN_DAY,
          onDateSelected: () => {},
        }),
      { wrapper: wrapper(createTestQueryClient()) },
    )

    act(() => {
      result.current.onOpenFromDiarySection()
    })
    await waitFor(() => {
      expect(result.current.page.kind).toBe("ready")
    })

    const page = result.current.page
    expect(page.kind === "ready" ? page.bookmark : undefined).toEqual({ kind: "none" })
  })

  it("灯りは終えたタスクの件数で決め、「この日に終えたこと」は4件までで残りを数える", async () => {
    const doneTasks = Array.from({ length: 10 }, (_, index) => ({
      id: `T-${String(index + 1)}`,
      summary: `架空のタスク${String(index + 1)}`,
    }))
    stubFetch(() => rpcOutput({ ...WRITTEN_DAY, doneTasks }))
    const { result } = renderHook(
      () =>
        useDiaryBook({
          calendar: CALENDAR,
          daySwitch: KNOWN_WRITTEN_DAY,
          onDateSelected: () => {},
        }),
      { wrapper: wrapper(createTestQueryClient()) },
    )

    act(() => {
      result.current.onOpenFromDiarySection()
    })
    await waitFor(() => {
      expect(result.current.page.kind).toBe("ready")
    })

    expect(result.current.page).toMatchObject({
      lampLevel: "lit",
      tasks: { items: doneTasks.slice(0, 4), moreCount: 6 },
    })
  })
})

describe("useDiaryBook（白紙の日）", () => {
  it("白紙の日は bookmark が pending で、押すと session.reflectAchievement を送り見ている日も変わって閉じる", async () => {
    stubFetch((call) =>
      rpcOutput(
        JSON.stringify(call.input) === JSON.stringify({ kind: "chosen", date: "2026-09-23" })
          ? BLANK_DAY
          : WRITTEN_DAY,
      ),
    )
    const spy: CommandSpy = (command) => sent.push(command)
    const sent: unknown[] = []
    const selected: string[] = []
    const { result } = renderHook(
      () =>
        useDiaryBook({
          calendar: CALENDAR,
          daySwitch: KNOWN_BLANK_DAY,
          onDateSelected: (date) => selected.push(date),
        }),
      { wrapper: wrapper(createTestQueryClient(), stateWith({}), spy) },
    )

    act(() => {
      result.current.onOpenFromDiarySection()
    })
    await waitFor(() => {
      expect(result.current.page.kind).toBe("ready")
    })

    const page = result.current.page
    expect(page.kind === "ready" ? page.bookmark.kind : undefined).toBe("pending")
    expect(result.current.dialogLabel).toBe("九月二十三日のページ（まだ白紙）")
    if (page.kind !== "ready" || page.right.kind !== "blank") {
      throw new Error("blank のはず")
    }
    expect(page.right.review.label).toBe("この日を振り返る")
    expect(page.right.review.availability).toEqual({ kind: "available" })
    const review = page.right.review

    act(() => {
      review.onReview()
    })

    expect(sent).toEqual([{ procedure: "session.reflectAchievement", date: "2026-09-23" }])
    expect(selected).toEqual(["2026-09-23"])
    expect(result.current.open).toBe(false)
  })

  it("空の日は押せず、押しても送らない", async () => {
    stubFetch(() => rpcOutput(EMPTY_BLANK_DAY))
    const spy: CommandSpy = (command) => sent.push(command)
    const sent: unknown[] = []
    const { result } = renderHook(
      () =>
        useDiaryBook({
          calendar: CALENDAR,
          daySwitch: KNOWN_BLANK_DAY,
          onDateSelected: () => {},
        }),
      { wrapper: wrapper(createTestQueryClient(), stateWith({}), spy) },
    )

    act(() => {
      result.current.onOpenFromDiarySection()
    })
    await waitFor(() => {
      expect(result.current.page.kind).toBe("ready")
    })

    const page = result.current.page
    if (page.kind !== "ready" || page.right.kind !== "blank") {
      throw new Error("blank のはず")
    }
    expect(page.right.review.availability.kind).toBe("blocked")
    const review = page.right.review

    act(() => {
      review.onReview()
    })
    expect(sent).toHaveLength(0)
  })
})

describe("useDiaryBook（前後の送りと目次）", () => {
  it("前後は日記のある日だけへ飛び、無ければ undefined", () => {
    stubFetch(() => rpcOutput(WRITTEN_DAY))
    const { result } = renderHook(
      () =>
        useDiaryBook({
          calendar: CALENDAR,
          daySwitch: KNOWN_WRITTEN_DAY,
          onDateSelected: () => {},
        }),
      { wrapper: wrapper(createTestQueryClient()) },
    )

    act(() => {
      result.current.onOpenFromDiarySection()
    })

    expect(result.current.previous).toEqual({ date: "2026-08-30", label: "8月30日" })
    expect(result.current.next).toEqual({ date: "2026-09-24", label: "9月24日" })

    act(() => {
      result.current.onNext()
    })
    expect(result.current.next).toBeUndefined()
  })

  it("目次は月ごとに畳み、選ぶとその日へ移って閉じる", () => {
    stubFetch(() => rpcOutput(WRITTEN_DAY))
    const { result } = renderHook(
      () =>
        useDiaryBook({
          calendar: CALENDAR,
          daySwitch: KNOWN_WRITTEN_DAY,
          onDateSelected: () => {},
        }),
      { wrapper: wrapper(createTestQueryClient()) },
    )

    act(() => {
      result.current.onOpenFromDiarySection()
    })
    act(() => {
      result.current.onToggleToc()
    })

    expect(result.current.toc.open).toBe(true)
    expect(result.current.toc.months.map((month) => month.heading)).toEqual([
      "2026年9月",
      "2026年8月",
    ])
    expect(result.current.toc.months[0]?.days.map((day) => day.date)).toEqual([
      "2026-09-24",
      "2026-09-16",
    ])

    act(() => {
      result.current.onSelectTocDate(dateKey("2026-08-20"))
    })
    expect(result.current.toc.open).toBe(false)
  })

  it("暦が取れていないときは前後も目次も空", () => {
    stubFetch(() => rpcOutput(WRITTEN_DAY))
    const { result } = renderHook(
      () =>
        useDiaryBook({
          calendar: EMPTY_CALENDAR,
          daySwitch: KNOWN_WRITTEN_DAY,
          onDateSelected: () => {},
        }),
      { wrapper: wrapper(createTestQueryClient()) },
    )

    act(() => {
      result.current.onOpenFromDiarySection()
    })

    expect(result.current.previous).toBeUndefined()
    expect(result.current.next).toBeUndefined()
    expect(result.current.toc.months).toEqual([])
  })
})

describe("useDiaryBook（書き終わりの知らせから開く）", () => {
  // `useDiaryBookOpenRequest` はこの起動のあいだ持ち続けるモジュールの外の store なので、
  // 以下の3件はファイルの最後に置き、「マウント時に既に無い」ことを見るテストを先に置く
  // （`requestDiaryBookOpen` を呼ぶのはこの3件だけ。呼んだ後の状態が他のテストの初回描画に
  // 混ざらないようにする）。
  it("マウント中に来た新しい合図も拾って開き直す", async () => {
    stubFetch(() => rpcOutput(WRITTEN_DAY))
    const { result } = renderHook(
      () =>
        useDiaryBook({
          calendar: CALENDAR,
          daySwitch: KNOWN_WRITTEN_DAY,
          onDateSelected: () => {},
        }),
      { wrapper: wrapper(createTestQueryClient()) },
    )
    expect(result.current.open).toBe(false)

    act(() => {
      requestDiaryBookOpen(dateKey("2026-09-16"))
    })

    expect(result.current.open).toBe(true)
    expect(result.current.openNote).toBe("書き終わりの知らせから開きました")
  })

  it("知らせの合図をマウント時に拾って開く", async () => {
    stubFetch(() => rpcOutput(WRITTEN_DAY))
    act(() => {
      requestDiaryBookOpen(dateKey("2026-09-16"))
    })

    const { result } = renderHook(
      () =>
        useDiaryBook({
          calendar: CALENDAR,
          daySwitch: KNOWN_WRITTEN_DAY,
          onDateSelected: () => {},
        }),
      { wrapper: wrapper(createTestQueryClient()) },
    )

    expect(result.current.open).toBe(true)
    expect(result.current.openNote).toBe("書き終わりの知らせから開きました")
    await waitFor(() => {
      expect(result.current.page.kind).toBe("ready")
    })
  })

  it("拾った合図は、画面を開き直しても（マウントし直しても）もう一度は開かない", () => {
    stubFetch(() => rpcOutput(WRITTEN_DAY))
    act(() => {
      requestDiaryBookOpen(dateKey("2026-09-16"))
    })
    const first = renderHook(
      () =>
        useDiaryBook({
          calendar: CALENDAR,
          daySwitch: KNOWN_WRITTEN_DAY,
          onDateSelected: () => {},
        }),
      { wrapper: wrapper(createTestQueryClient()) },
    )
    expect(first.result.current.open).toBe(true)
    first.unmount()

    const second = renderHook(
      () =>
        useDiaryBook({
          calendar: CALENDAR,
          daySwitch: KNOWN_WRITTEN_DAY,
          onDateSelected: () => {},
        }),
      { wrapper: wrapper(createTestQueryClient()) },
    )
    expect(second.result.current.open).toBe(false)
  })
})
