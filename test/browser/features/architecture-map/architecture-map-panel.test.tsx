import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { ArchitectureMapPanel } from "../../../../src/browser/features/architecture-map/architecture-map-panel.tsx"
import { useArchitectureMapSelection } from "../../../../src/browser/features/architecture-map/architecture-map-selection.ts"
import type { MapView } from "../../../../src/shared/architecture-map/map-view.ts"
import { createTestQueryClient } from "../../query-client.tsx"
import { rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../rpc-fetch-stub.ts"

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  cleanup()
  fetchStub?.restore()
  fetchStub = undefined
  useArchitectureMapSelection.setState({
    selected: undefined,
    lit: undefined,
    expanded: false,
    layer: "structure",
    badge: undefined,
    sidebarTab: "tasks",
    unseenPointCount: 0,
  })
})

const WHOLE: MapView = {
  level: 1,
  boxes: [
    {
      id: "alpha",
      title: "アルファ",
      level: 1,
      external: false,
      hasChildren: false,
      paths: [],
      problems: [],
    },
  ],
  edges: [],
  intendedEdges: [],
  closedCount: 0,
  findings: [],
}

describe("ArchitectureMapPanel の濃淡の凡例", () => {
  it("構造では出ず、理由と変化ではそれぞれの1文が切り替えの下に出る", async () => {
    fetchStub = stubRpcFetch((call) =>
      call.procedure === "architectureMap/changesSinceViewed"
        ? rpcOutput({ kind: "ready", modules: [] })
        : rpcOutput({
            kind: "ready",
            source: { producer: "架空 0.0.1", commit: "abc" },
            overview: "架空の概要",
            view: WHOLE,
          }),
    )
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <ArchitectureMapPanel />
      </QueryClientProvider>,
    )
    await screen.findByRole("radiogroup", { name: "レイヤー" })
    expect(screen.queryByTestId("map-layer-legend")).toBeNull()

    fireEvent.click(screen.getByRole("radio", { name: "理由" }))
    expect(screen.getByText("濃いほど決定の記録が多い")).toBeTruthy()

    fireEvent.click(screen.getByRole("radio", { name: "変化" }))
    expect(screen.getByText("濃いほど30日の commits が多い")).toBeTruthy()
    expect(screen.queryByText("濃いほど決定の記録が多い")).toBeNull()

    fireEvent.click(screen.getByRole("radio", { name: "構造" }))
    expect(screen.queryByTestId("map-layer-legend")).toBeNull()
  })
})
