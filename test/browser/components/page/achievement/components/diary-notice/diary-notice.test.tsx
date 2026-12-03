import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { DiaryNotice } from "../../../../../../../src/browser/components/page/achievement/components/diary-notice/diary-notice.tsx"
import { useDiaryBookOpenRequest } from "../../../../../../../src/browser/components/page/achievement/hooks/use-diary-book-open-request.ts"
import type { DateKey } from "../../../../../../../src/shared/diary/date-key.ts"
import type { SessionState } from "../../../../../../../src/shared/session/session-state.ts"
import { dateKey } from "../../../../../../fixture/date-key.ts"
import { putSession, putState, stateWith } from "../../../../../session-store.ts"

/**
 * 書き終わりの知らせ（`docs/architecture/screen-design.md`「書き終わりの知らせ」）。フィクスチャの日付は
 */

afterEach(() => {
  cleanup()
  window.location.hash = ""
})

function renderNotice(state: SessionState): ReturnType<typeof render> {
  putSession(state)
  return render(<DiaryNotice />)
}

describe("DiaryNotice", () => {
  it("書いている間は何も出さない", () => {
    renderNotice(
      stateWith({
        diaryWriting: {
          kind: "writing",
          date: dateKey("2026-09-20"),
          startedAt: 0,
          stage: "write",
        },
      }),
    )
    expect(screen.queryByRole("status")).toBeNull()
  })

  it("書き上がったら日付と2つのボタンを出す", () => {
    renderNotice(
      stateWith({
        diaryWriting: { kind: "written", date: dateKey("2026-09-20"), writtenAt: 1000 },
      }),
    )

    expect(
      screen.getAllByRole("status").some((live) => live.textContent?.includes("ができました")),
    ).toBe(true)
    expect(screen.getByText("9月20日のページができました")).toBeDefined()
    expect(screen.getByRole("button", { name: "日記帳で開く" })).toBeDefined()
    expect(screen.getByRole("button", { name: "知らせを消す" })).toBeDefined()
  })

  it("×を押すと消える", () => {
    renderNotice(
      stateWith({
        diaryWriting: { kind: "written", date: dateKey("2026-09-20"), writtenAt: 1000 },
      }),
    )

    fireEvent.click(screen.getByRole("button", { name: "知らせを消す" }))

    expect(screen.queryByRole("status")).toBeNull()
  })

  it("「日記帳で開く」を押すと消え、その日へ遷移して見開きを開く通知を送る", () => {
    renderNotice(
      stateWith({
        diaryWriting: { kind: "written", date: dateKey("2026-09-20"), writtenAt: 1000 },
      }),
    )

    fireEvent.click(screen.getByRole("button", { name: "日記帳で開く" }))

    expect(screen.queryByRole("status")).toBeNull()
    expect(window.location.hash).toBe("#achievement?date=2026-09-20")
    const received: DateKey[] = []
    renderHook(() => {
      useDiaryBookOpenRequest((date) => {
        received.push(date)
      })
    })
    expect(received).toEqual(["2026-09-20"])
  })

  it("消したあとでも、別の日が書き上がれば出し直す", () => {
    renderNotice(
      stateWith({
        diaryWriting: { kind: "written", date: dateKey("2026-09-20"), writtenAt: 1000 },
      }),
    )
    fireEvent.click(screen.getByRole("button", { name: "知らせを消す" }))
    expect(screen.queryByRole("status")).toBeNull()

    act(() => {
      putState(
        stateWith({
          diaryWriting: { kind: "written", date: dateKey("2026-09-21"), writtenAt: 2000 },
        }),
      )
    })

    expect(screen.getByText("9月21日のページができました")).toBeDefined()
  })
})
