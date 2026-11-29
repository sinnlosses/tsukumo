import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { Sidebar } from "../../../../../src/browser/components/frame/sidebar/sidebar.tsx"
import { useArchitectureMapSelection } from "../../../../../src/browser/features/architecture-map/architecture-map-selection.ts"
import type {
  MapView,
  MapViewResponse,
} from "../../../../../src/shared/architecture-map/map-view.ts"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { createTestQueryClient } from "../../../query-client.tsx"
import { rpcError, rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../../rpc-fetch-stub.ts"
import { putSession } from "../../../session-store.ts"

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  cleanup()
  fetchStub?.restore()
  fetchStub = undefined
  useArchitectureMapSelection.setState({
    selected: undefined,
    expanded: false,
    layer: "structure",
    sidebarTab: "tasks",
  })
})

function viewOf(extra: Partial<MapView>): MapView {
  return {
    level: 1,
    boxes: [
      {
        id: "alpha",
        title: "アルファ",
        level: 1,
        external: false,
        hasChildren: true,
        paths: [],
        problems: [],
      },
    ],
    edges: [],
    intendedEdges: [],
    closedCount: 0,
    findings: [],
    ...extra,
  }
}

async function layerLabels(view: MapView): Promise<readonly (string | null)[]> {
  const reply: MapViewResponse = {
    kind: "ready",
    source: { producer: "架空 0.0.1", commit: "abc" },
    view,
  }
  fetchStub = stubRpcFetch((call) =>
    call.procedure.includes("architectureMap") && !call.procedure.includes("changesSinceViewed")
      ? rpcOutput(reply)
      : rpcError(500),
  )
  putSession({ ...INITIAL_SESSION_STATE })
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <Sidebar />
    </QueryClientProvider>,
  )
  fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
  const group = await screen.findByRole("radiogroup", { name: "レイヤー" })
  return Array.from(group.querySelectorAll("[role='radio']"), (radio) => radio.textContent)
}

describe("地図のレイヤーの切り替え", () => {
  it("物差しの欄のある地図では「兆候」が末尾に出る", async () => {
    expect(
      await layerLabels(viewOf({ measures: { complete: true, signCountByKind: {} } })),
    ).toEqual(["構造", "理由", "変化", "兆候"])
  })

  it("物差しの欄の無い地図では3つのまま", async () => {
    expect(await layerLabels(viewOf({}))).toEqual(["構造", "理由", "変化"])
  })
})
