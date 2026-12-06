import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import {
  BoxChange,
  BoxReason,
} from "../../../../../src/browser/features/architecture-map/components/map-layer-description.tsx"
import type { MapView, MapViewBox } from "../../../../../src/shared/architecture-map/map-view.ts"
import { createTestQueryClient } from "../../../query-client.tsx"

afterEach(cleanup)

const ALPHA: MapViewBox = {
  id: "a",
  title: "アルファ",
  level: 1,
  external: false,
  hasChildren: false,
  paths: [],
  problems: [],
}

function viewOf(intendedEdges: MapView["intendedEdges"]): MapView {
  return {
    level: 1,
    boxes: [ALPHA, { ...ALPHA, id: "b", title: "ベータ" }],
    edges: [],
    intendedEdges,
    closedCount: 0,
    findings: [],
  }
}

describe("意図したつながり", () => {
  it("理由の欄が無い地図では、本数の行だけが出る", () => {
    const view = viewOf([{ from: "a", to: "b", origin: "definition" }])
    const { container } = render(<BoxReason box={ALPHA} view={view} overview={view} />)

    expect(container.textContent).toContain("意図したつながり")
    expect(container.textContent).toContain("定義 1本")
    expect(container.textContent).not.toContain("ほか")
  })

  it("構造・変化のレイヤーの項目には出ない", () => {
    const view = viewOf([{ from: "a", to: "b", reason: "R", origin: "definition" }])
    const { container } = render(
      <QueryClientProvider client={createTestQueryClient()}>
        <BoxChange box={ALPHA} view={view} />
      </QueryClientProvider>,
    )

    expect(container.textContent).not.toContain("意図したつながり")
  })
})
