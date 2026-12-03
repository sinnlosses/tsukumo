import { describe, expect, it } from "vitest"

import { recordClockStamp } from "../../../../../../src/browser/components/page/conversation/domain/clock-stamp.ts"

const TIME_ZONE = "Asia/Tokyo"
const EPOCH_MILLISECONDS = Temporal.ZonedDateTime.from(
  `2026-09-23T09:05:30+09:00[${TIME_ZONE}]`,
).epochMilliseconds

describe("recordClockStamp", () => {
  it("stamped と recovered は HH:MM と dateTime にする", () => {
    const expected = { kind: "known", dateTime: "2026-09-23T09:05+09:00", text: "09:05" }
    expect(recordClockStamp({ kind: "stamped", at: EPOCH_MILLISECONDS }, TIME_ZONE)).toEqual(
      expected,
    )
    expect(recordClockStamp({ kind: "recovered", at: EPOCH_MILLISECONDS }, TIME_ZONE)).toEqual(
      expected,
    )
  })

  it("restored は unknown にする", () => {
    expect(recordClockStamp({ kind: "restored" }, TIME_ZONE)).toEqual({ kind: "unknown" })
  })
})
