import { describe, expect, it } from "vitest"

import { roomName } from "../../../src/browser/domain/room.ts"
import { checkedSessionSlot } from "../../fixture/session-slot.ts"

describe("roomName", () => {
  it("1番から12番までは互いに違う名前で、先頭は「空色の間」", () => {
    const named = Array.from({ length: 12 }, (_, index) => roomName(checkedSessionSlot(index + 1)))

    expect(named[0]).toBe("空色の間")
    expect(new Set(named).size).toBe(12)
    expect(named.some((name) => /^\d+$/.test(name))).toBe(false)
  })

  it("13番から先は番号のまま", () => {
    expect(roomName(checkedSessionSlot(13))).toBe("13")
    expect(roomName(checkedSessionSlot(20))).toBe("20")
  })
})
