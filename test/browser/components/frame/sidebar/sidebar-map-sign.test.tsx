import { fireEvent, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type { MapView, MapViewBox } from "../../../../../src/shared/architecture-map/map-view.ts"
import {
  WHOLE,
  box,
  openLayer,
  registerMapTabCleanup,
  renderMapView,
} from "./sidebar-map-tab-fixture.tsx"

registerMapTabCleanup()

function signed(extra: Partial<MapViewBox>): MapViewBox {
  return box("alpha", { title: "アルファ", ...extra })
}

function viewOf(
  boxes: readonly MapViewBox[],
  complete = true,
  signCountByKind: Readonly<Record<string, number>> = {},
): MapView {
  return {
    ...WHOLE,
    boxes,
    edges: [],
    measures: { complete, signCountByKind },
  }
}

const CYCLE_ONE = signed({ signCount: { total: 1, byKind: { cycle: 1 } } })
const NO_SIGN = signed({ signCount: { total: 0, byKind: {} } })

describe("Sidebar の兆候のレイヤー", () => {
  it("何も選ばないと、種類ごとの件数が出る", async () => {
    await openLayer(viewOf([CYCLE_ONE], true, { cycle: 1 }), "兆候")

    expect(await screen.findByText("循環依存")).toBeTruthy()
    expect(screen.getByText("1件")).toBeTruthy()
  })

  it("兆候が0件の地図でも「兆候」が出て、0件と分かる1行が出る", async () => {
    await openLayer(viewOf([NO_SIGN]), "兆候")

    expect(await screen.findByText("兆候は 0件")).toBeTruthy()
  })

  it("履歴が浅い地図では、浅い履歴で数えた件数と添える", async () => {
    await openLayer(viewOf([NO_SIGN], false), "兆候")

    expect(await screen.findByText("浅い履歴で数えた件数")).toBeTruthy()
  })

  it("構造のレイヤーには兆候の項目が出ない", async () => {
    await openLayer(viewOf([CYCLE_ONE], true, { cycle: 1 }), "兆候")
    await screen.findByText("循環依存")

    fireEvent.click(screen.getByRole("radio", { name: "構造" }))

    expect(screen.queryByText("循環依存")).toBeNull()
  })

  it.each([
    [
      "物差しの欄のある地図では「兆候」が末尾に出る",
      viewOf([CYCLE_ONE]),
      ["構造", "理由", "変化", "兆候"],
    ],
    ["物差しの欄の無い地図では3つのまま", WHOLE, ["構造", "理由", "変化"]],
  ] as const)("レイヤーの切り替え: %s", async (_name, view, labels) => {
    renderMapView(view)
    fireEvent.click(await screen.findByRole("tab", { name: "地図" }))

    const group = await screen.findByRole("radiogroup", { name: "レイヤー" })

    expect(
      Array.from(group.querySelectorAll("[role='radio']"), (radio) => radio.textContent),
    ).toEqual(labels)
  })
})
