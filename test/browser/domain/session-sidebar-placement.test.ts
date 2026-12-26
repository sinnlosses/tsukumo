import { describe, expect, it } from "vitest"

import {
  conversationTierOf,
  type SessionSidebarPlacement,
  sessionSidebarPlacementOf,
} from "../../../src/browser/domain/session-sidebar-placement.ts"

describe("sessionSidebarPlacementOf", () => {
  it("1001px から会話の画面と並べ、1000px 以下は引き出しにする", () => {
    expect(placementAt({ viewportWidth: 1001 }).kind).toBe("beside")
    expect(placementAt({ viewportWidth: 1000 })).toEqual({ kind: "overlay", open: false })
    expect(placementAt({ viewportWidth: 390, drawerOpen: true })).toEqual({
      kind: "overlay",
      open: true,
    })
  })

  it("畳むのは並べられる幅だけ", () => {
    expect(placementAt({ viewportWidth: 1440, folded: true })).toEqual({ kind: "folded" })
    expect(placementAt({ viewportWidth: 1000, folded: true }).kind).toBe("overlay")
  })

  it("格子の iframe の中と、概況が届く前は置かない", () => {
    expect(placementAt({ embedded: true })).toEqual({ kind: "none" })
    expect(placementAt({ overviewsArrived: false })).toEqual({ kind: "none" })
  })

  it("幅は 240px から 480px まで、会話の画面に 761px を残す範囲に収める", () => {
    expect(widthAt(1440, 320)).toEqual({ now: 320, min: 240, max: 480 })
    expect(widthAt(1440, 100)).toMatchObject({ now: 240 })
    expect(widthAt(1440, 900)).toMatchObject({ now: 480 })
    expect(widthAt(1100, 480)).toEqual({ now: 339, min: 240, max: 339 })
    expect(widthAt(1001, 320)).toEqual({ now: 240, min: 240, max: 240 })
  })
})

describe("conversationTierOf", () => {
  it("並べていなければビューポートの幅で決める", () => {
    const tierAt = (viewportWidth: number): string =>
      conversationTierOf(viewportWidth, { kind: "none" })

    expect([760, 761, 1100, 1101].map(tierAt)).toEqual(["phone", "rail", "rail", "wide"])
  })

  it("並べたら、サイドバーを引いて残る幅で決める", () => {
    const beside: SessionSidebarPlacement = {
      kind: "beside",
      width: { now: 320, min: 240, max: 480 },
    }

    expect(conversationTierOf(1100 + 320, beside)).toBe("rail")
    expect(conversationTierOf(1101 + 320, beside)).toBe("wide")
    expect(conversationTierOf(1420, { kind: "folded" })).toBe("wide")
  })
})

type PlacementInput = Parameters<typeof sessionSidebarPlacementOf>[0]

function placementAt(change: Partial<PlacementInput>): SessionSidebarPlacement {
  return sessionSidebarPlacementOf({
    embedded: false,
    overviewsArrived: true,
    viewportWidth: 1440,
    folded: false,
    drawerOpen: false,
    width: 320,
    ...change,
  })
}

function widthAt(viewportWidth: number, width: number): unknown {
  const placement = placementAt({ viewportWidth, width })
  return placement.kind === "beside" ? placement.width : placement.kind
}
