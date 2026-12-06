import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { BoxSign } from "../../../../../src/browser/features/architecture-map/components/map-sign-description.tsx"
import type { MapView, MapViewBox } from "../../../../../src/shared/architecture-map/map-view.ts"

afterEach(cleanup)

const REASON = "架空の理由をそのまま出す"

const ACKNOWLEDGED: NonNullable<MapViewBox["acknowledged"]> = [
  {
    kind: "unstable-base",
    boxes: ["a"],
    remedies: ["separate-stable-part"],
    dependents: 3,
    commits: 5,
    reason: REASON,
    acknowledgedCount: 2,
  },
]

function boxOf(extra: Partial<MapViewBox>): MapViewBox {
  return {
    id: "a",
    title: "アルファ",
    level: 2,
    external: false,
    hasChildren: false,
    paths: [],
    problems: [],
    ...extra,
  }
}

function viewOf(box: MapViewBox): MapView {
  return {
    level: 2,
    boxes: [box],
    edges: [],
    intendedEdges: [],
    closedCount: 0,
    findings: [],
    measures: {
      complete: true,
      signCountByKind: {},
      trend: [
        {
          kind: "reason-gap",
          points: [
            { end: "e1", count: 6 },
            { end: "e0", count: 8 },
          ],
        },
        { kind: "unstable-base", points: [{ end: "e1", count: 11 }] },
      ],
    },
  }
}

describe("BoxSign の承知した兆候と傾向", () => {
  it("承知した兆候だけのモジュールは、聞くボタンが出ず、理由が字のまま出る", () => {
    const box = boxOf({ signCount: { total: 0, byKind: {} }, acknowledged: ACKNOWLEDGED })
    const { container, queryByRole } = render(<BoxSign box={box} view={viewOf(box)} />)

    expect(queryByRole("button")).toBeNull()
    expect(container.textContent).toContain(REASON)
    expect(container.textContent).toContain("承知した兆候 1件")
    expect(container.textContent).toContain("承知した時点 2 → 今 3")
  })

  it("知らせる兆候の区画のあとに承知した兆候の区画が出る", () => {
    const box = boxOf({
      signCount: { total: 1, byKind: { "reason-gap": 1 } },
      signs: [{ kind: "reason-gap", boxes: ["a"], commits: 6, remedies: ["link-adr"] }],
      acknowledged: ACKNOWLEDGED,
    })
    const text = render(<BoxSign box={box} view={viewOf(box)} />).container.textContent

    expect(text.indexOf("兆候 1件")).toBeLessThan(text.indexOf("承知した兆候 1件"))
  })

  it("傾向は、出ている種類ごとに、差が付く種類と付かない種類で出る", () => {
    const box = boxOf({
      signCount: { total: 1, byKind: { "reason-gap": 1 } },
      signs: [{ kind: "reason-gap", boxes: ["a"], commits: 6, remedies: ["link-adr"] }],
      acknowledged: ACKNOWLEDGED,
    })
    const text = render(<BoxSign box={box} view={viewOf(box)} />).container.textContent

    expect(text).toContain("8 → 6件")
    expect(text).toContain("7日前より2件減")
    expect(text).toContain("11件")
    expect(text).not.toContain("11件　7日前")
  })
})
