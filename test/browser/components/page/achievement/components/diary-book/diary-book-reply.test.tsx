import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react"
import type { ReactElement } from "react"
import { afterEach, describe, expect, it } from "vitest"

import { DiaryBook } from "../../../../../../../src/browser/components/page/achievement/components/diary-book/diary-book.tsx"
import {
  useDiaryBook,
  type DiaryBookModel,
} from "../../../../../../../src/browser/components/page/achievement/hooks/use-diary-book.ts"
import type { DailyAchievement } from "../../../../../../../src/shared/achievement/achievement.ts"
import type { DateKey } from "../../../../../../../src/shared/diary/date-key.ts"
import type { DailyDiaryStatus, Diary } from "../../../../../../../src/shared/diary/diary.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../../src/shared/session/session-state.ts"
import { characterPackName } from "../../../../../../fixture/character.ts"
import { dateKey } from "../../../../../../fixture/date-key.ts"
import { createTestQueryClient, queryClientWrapper } from "../../../../../query-client.tsx"
import {
  rpcOutput,
  stubRpcFetch,
  type RpcCall,
  type RpcFetchStub,
} from "../../../../../rpc-fetch-stub.ts"
import { putSession } from "../../../../../session-store.ts"

// 見開きの右ページのひとことの列だけを測る。日記とひとことは架空。

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  cleanup()
  fetchStub?.restore()
  fetchStub = undefined
})

const DAY_REPLIED = dateKey("2026-09-16")
const DAY_NEXT = dateKey("2026-09-17")
const TODAY = dateKey("2026-09-24")

function diaryOf(date: DateKey, reply?: Diary["reply"]): Diary {
  return {
    version: 1,
    date,
    paragraphs: [
      {
        writtenAt: `${date}T21:40:00+09:00`,
        body: "架空の日記の本文。",
        expression: "proud",
        writer: { pack: characterPackName("fixture"), name: "架空の名前" },
      },
    ],
    bookmark: { kind: "none" },
    ...(reply === undefined ? {} : { reply }),
  }
}

function dayOf(date: DateKey, diary: DailyDiaryStatus): DailyAchievement {
  return {
    kind: "known",
    date,
    today: TODAY,
    doneTasks: [{ id: "架空-1", summary: "架空の題1" }],
    graduations: [],
    milestones: [],
    diary,
  }
}

const DAYS: Readonly<Record<string, DailyAchievement>> = {
  [DAY_REPLIED]: dayOf(DAY_REPLIED, {
    kind: "written",
    diary: diaryOf(DAY_REPLIED, {
      writtenAt: "2026-09-16T22:10:00+09:00",
      body: "架空のひとこと",
    }),
  }),
  [DAY_NEXT]: dayOf(DAY_NEXT, { kind: "written", diary: diaryOf(DAY_NEXT) }),
}

function replyOf(call: RpcCall): ReturnType<typeof rpcOutput> {
  if (call.procedure === "achievement/diaryIndex") {
    return rpcOutput([])
  }
  const date = JSON.stringify(call.input).match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? ""
  return rpcOutput(DAYS[date] ?? dayOf(dateKey(date), { kind: "none" }))
}

async function openBookOn(date: DateKey): Promise<void> {
  fetchStub = stubRpcFetch(replyOf)
  putSession(INITIAL_SESSION_STATE, () => {})
  let opened: DiaryBookModel | undefined
  function Book(): ReactElement {
    const model = useDiaryBook({
      calendar: { kind: "loading" },
      daySwitch: { kind: "known", date, today: TODAY },
      onDateSelected: () => {},
    })
    opened = model
    return <DiaryBook {...model} />
  }
  render(<Book />, { wrapper: queryClientWrapper(createTestQueryClient()) })
  act(() => {
    opened?.onOpenFromDiarySection()
  })
  await waitFor(() => {
    expect(opened?.page.kind).toBe("ready")
  })
}

describe("見開きのひとことの列", () => {
  it("ひとことを返した日は、本文の後ろに列を出し、返す操作を置かない", async () => {
    await openBookOn(DAY_REPLIED)

    const line = await screen.findByRole("figure", { name: "あなたのひとこと" })
    expect(line.textContent).toContain("架空のひとこと")
    expect(line.textContent).toContain("9月16日 22:10")
    const body = line.parentElement
    expect(body?.lastElementChild).toBe(line)
    expect(body?.textContent?.indexOf("架空の日記の本文。")).toBeLessThan(
      body?.textContent?.indexOf("架空のひとこと") ?? -1,
    )
    expect(within(line).queryByRole("button")).toBeNull()
    expect(screen.queryByRole("textbox")).toBeNull()
    expect(screen.queryByRole("button", { name: /ひとこと返す|直す|消す/ })).toBeNull()
  })

  it("次の日のページには、前の日のひとことを出さない", async () => {
    await openBookOn(DAY_NEXT)

    expect(await screen.findByText("架空の日記の本文。")).toBeDefined()
    expect(screen.queryByRole("figure", { name: "あなたのひとこと" })).toBeNull()
    expect(screen.queryByText("架空のひとこと")).toBeNull()
  })

  it("白紙の日は列を出さない", async () => {
    await openBookOn(dateKey("2026-09-18"))

    expect(await screen.findByText("このページは、まだ白紙。")).toBeDefined()
    expect(screen.queryByRole("figure", { name: "あなたのひとこと" })).toBeNull()
  })
})
