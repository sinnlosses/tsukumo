import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { Sidebar } from "../../../../../src/browser/components/frame/sidebar/sidebar.tsx"
import { useArchitectureMapSelection } from "../../../../../src/browser/features/architecture-map/architecture-map-selection.ts"
import type { MapView, MapViewBox } from "../../../../../src/shared/architecture-map/map-view.ts"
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

function box(extra: Partial<MapViewBox>): MapViewBox {
  return {
    id: "alpha",
    title: "アルファ",
    level: 1,
    external: false,
    hasChildren: true,
    paths: [],
    problems: [],
    ...extra,
  }
}

function viewOf(
  boxes: readonly MapViewBox[],
  complete = true,
  signCountByKind: Readonly<Record<string, number>> = {},
): MapView {
  return {
    level: 1,
    boxes,
    edges: [],
    intendedEdges: [],
    closedCount: 0,
    findings: [],
    measures: { complete, signCountByKind },
  }
}

async function openSignLayer(view: MapView): Promise<void> {
  fetchStub = stubRpcFetch((call) =>
    call.procedure.includes("architectureMap") && !call.procedure.includes("changesSinceViewed")
      ? rpcOutput({
          kind: "ready",
          source: { producer: "架空 0.0.1", commit: "abc" },
          view,
        })
      : rpcError(500),
  )
  putSession({ ...INITIAL_SESSION_STATE })
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <Sidebar />
    </QueryClientProvider>,
  )
  fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
  fireEvent.click(await screen.findByRole("radio", { name: "兆候" }))
}

describe("Sidebar の兆候のレイヤー", () => {
  it("何も選ばないと、種類ごとの件数が出る", async () => {
    await openSignLayer(
      viewOf([box({ signCount: { total: 1, byKind: { cycle: 1 } } })], true, { cycle: 1 }),
    )

    expect(await screen.findByText("循環依存")).toBeTruthy()
    expect(screen.getByText("1件")).toBeTruthy()
  })

  it("兆候が0件の地図でも「兆候」が出て、0件と分かる1行が出る", async () => {
    await openSignLayer(viewOf([box({ signCount: { total: 0, byKind: {} } })]))

    expect(await screen.findByText("兆候は 0件")).toBeTruthy()
  })

  it("履歴が浅い地図では、浅い履歴で数えた件数と添える", async () => {
    await openSignLayer(viewOf([box({ signCount: { total: 0, byKind: {} } })], false))

    expect(await screen.findByText("浅い履歴で数えた件数")).toBeTruthy()
  })

  it("構造のレイヤーには兆候の項目が出ない", async () => {
    await openSignLayer(
      viewOf([box({ signCount: { total: 1, byKind: { cycle: 1 } } })], true, { cycle: 1 }),
    )
    await screen.findByText("循環依存")

    fireEvent.click(screen.getByRole("radio", { name: "構造" }))

    expect(screen.queryByText("循環依存")).toBeNull()
  })
})
