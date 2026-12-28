import { describe, expect, it } from "vitest"

import {
  conversationTierOf,
  type SessionSidebarPlacement,
  sessionSidebarPlacementOf,
  sessionSidebarRoomOf,
} from "../../../src/browser/domain/session-sidebar-placement.ts"

describe("sessionSidebarPlacementOf", () => {
  it("幅 320px なら 1701px から並べ、1001〜1700px はドック、1000px 以下は引き出しにする", () => {
    expect([1000, 1001, 1440, 1700, 1701, 1920].map((width) => kindAt(width, 320))).toEqual([
      "overlay",
      "dock",
      "dock",
      "dock",
      "beside",
      "beside",
    ])
    expect(placementAt({ viewportWidth: 1440, drawerOpen: true })).toEqual({
      kind: "dock",
      open: true,
      collapsed: false,
    })
    expect(placementAt({ viewportWidth: 390, drawerOpen: true })).toEqual({
      kind: "overlay",
      open: true,
    })
  })

  it("ドックと並べる境目は、可動域に収めた幅で動く", () => {
    expect([1620, 1621].map((width) => kindAt(width, 240))).toEqual(["dock", "beside"])
    expect([1860, 1861].map((width) => kindAt(width, 480))).toEqual(["dock", "beside"])
    expect([1620, 1621].map((width) => kindAt(width, 100))).toEqual(["dock", "beside"])
    expect([1860, 1861].map((width) => kindAt(width, 900))).toEqual(["dock", "beside"])
  })

  it("畳んだことが効くのは並べられる幅だけで、畳むと顔の列になる", () => {
    expect(placementAt({ viewportWidth: 1920, folded: true, drawerOpen: true })).toEqual({
      kind: "dock",
      open: false,
      collapsed: true,
    })
    expect(placementAt({ viewportWidth: 1440, folded: true })).toEqual({
      kind: "dock",
      open: false,
      collapsed: false,
    })
    expect(placementAt({ viewportWidth: 1000, folded: true }).kind).toBe("overlay")
  })

  it("並べた幅は 240px から 480px まで、会話の画面に 1381px を残す範囲に収める", () => {
    expect(widthAt(1920, 320)).toEqual({ now: 320, min: 240, max: 480 })
    expect(widthAt(1920, 100)).toMatchObject({ now: 240 })
    expect(widthAt(1920, 900)).toMatchObject({ now: 480 })
    expect(widthAt(1800, 320)).toEqual({ now: 320, min: 240, max: 419 })
    expect(widthAt(1621, 240)).toEqual({ now: 240, min: 240, max: 240 })
  })
})

describe("sessionSidebarRoomOf", () => {
  it("会話の画面の左に取る幅は、並べたら今の幅、ドックなら 56px、ほかは 0", () => {
    expect(sessionSidebarRoomOf(placementAt({ viewportWidth: 1920, width: 360 }))).toBe(360)
    expect(sessionSidebarRoomOf(placementAt({ viewportWidth: 1440 }))).toBe(56)
    expect(sessionSidebarRoomOf(placementAt({ viewportWidth: 1920, folded: true }))).toBe(56)
    expect(sessionSidebarRoomOf(placementAt({ viewportWidth: 1000 }))).toBe(0)
  })
})

describe("conversationTierOf", () => {
  it("並べていなければビューポートの幅で決める", () => {
    const tierAt = (viewportWidth: number): string =>
      conversationTierOf(viewportWidth, { kind: "overlay", open: false })

    expect([760, 761, 1100, 1101].map(tierAt)).toEqual(["phone", "rail", "rail", "wide"])
  })

  it("ドックなら、ドックの 56px を引いて残る幅で決める", () => {
    const tierAt = (viewportWidth: number): string =>
      conversationTierOf(viewportWidth, placementAt({ viewportWidth }))

    expect([1156, 1157, 1280, 1440].map(tierAt)).toEqual(["rail", "wide", "wide", "wide"])
  })

  it("並べているあいだは、会話の画面に 1381px 残るので3列", () => {
    const tierAt = (viewportWidth: number, width: number): string =>
      conversationTierOf(viewportWidth, placementAt({ viewportWidth, width }))

    expect([tierAt(1621, 240), tierAt(1701, 320), tierAt(1861, 480)]).toEqual([
      "wide",
      "wide",
      "wide",
    ])
    expect(conversationTierOf(1440, placementAt({ viewportWidth: 1920, folded: true }))).toBe(
      "wide",
    )
  })
})

type PlacementInput = Parameters<typeof sessionSidebarPlacementOf>[0]

function placementAt(change: Partial<PlacementInput>): SessionSidebarPlacement {
  return sessionSidebarPlacementOf({
    viewportWidth: 1440,
    folded: false,
    drawerOpen: false,
    width: 320,
    ...change,
  })
}

function kindAt(viewportWidth: number, width: number): SessionSidebarPlacement["kind"] {
  return placementAt({ viewportWidth, width }).kind
}

function widthAt(viewportWidth: number, width: number): unknown {
  const placement = placementAt({ viewportWidth, width })
  return placement.kind === "beside" ? placement.width : placement.kind
}
