import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import {
  requestDiaryBookOpen,
  useDiaryBookOpenRequest,
} from "../../../../../../src/browser/components/page/achievement/hooks/use-diary-book-open-request.ts"
import type { DateKey } from "../../../../../../src/shared/diary/date-key.ts"
import { dateKey } from "../../../../../fixture/date-key.ts"

/**
 * 画面をまたいで見開きを開く一回限りの合図。この起動のあいだ持ち続ける
 * モジュールの外の store なので、受け手が受け取った日を順に登録して見る。
 */

afterEach(() => {
  cleanup()
})

describe("useDiaryBookOpenRequest", () => {
  it("合図のたびにその日で1回ずつ受け取り、同じ日の2回目も受け取る", () => {
    const received: DateKey[] = []
    renderHook(() => {
      useDiaryBookOpenRequest((date) => {
        received.push(date)
      })
    })

    act(() => {
      requestDiaryBookOpen(dateKey("2026-09-21"))
    })
    act(() => {
      requestDiaryBookOpen(dateKey("2026-09-22"))
    })
    act(() => {
      requestDiaryBookOpen(dateKey("2026-09-22"))
    })

    expect(received).toEqual(["2026-09-21", "2026-09-22", "2026-09-22"])
  })
})
