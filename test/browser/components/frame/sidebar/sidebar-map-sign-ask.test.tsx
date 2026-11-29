import { QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { Sidebar } from "../../../../../src/browser/components/frame/sidebar/sidebar.tsx"
import { useComposerDraft } from "../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import "../../../../../src/browser/components/page/conversation/stores/composer-sign-ask.ts"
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
  useComposerDraft.setState(useComposerDraft.getInitialState(), true)
  useArchitectureMapSelection.setState({
    selected: undefined,
    expanded: false,
    layer: "structure",
    sidebarTab: "tasks",
    badge: undefined,
    signAsk: undefined,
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

function viewOf(boxes: readonly MapViewBox[]): MapView {
  return {
    level: 1,
    boxes,
    edges: [],
    intendedEdges: [],
    closedCount: 0,
    findings: [],
    measures: { complete: true, signCountByKind: { cycle: 1 } },
  }
}

async function openLayer(view: MapView, layer: string): Promise<void> {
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
  fireEvent.click(await screen.findByRole("radio", { name: layer }))
}

function select(target: MapViewBox, view: MapView): void {
  act(() => {
    useArchitectureMapSelection.getState().selectBox({ box: target, view, by: "screen" })
  })
}

const SIGNED = box({ signCount: { total: 1, byKind: { cycle: 1 } } })

describe("Sidebar の「兆候について聞く」", () => {
  it("兆候のあるモジュールを選んで押すと、入力欄に下書きとバッジが入る", async () => {
    const view = viewOf([SIGNED])
    await openLayer(view, "兆候")
    select(SIGNED, view)

    fireEvent.click(await screen.findByRole("button", { name: "アルファの兆候について聞く" }))

    expect(useComposerDraft.getState().draft.text).toBe("循環依存 1件について聞きたい")
    expect(useArchitectureMapSelection.getState().badge?.id).toBe("alpha")
  })

  it("何も選んでいないと出ない", async () => {
    await openLayer(viewOf([SIGNED]), "兆候")

    await screen.findByText("循環依存")
    expect(screen.queryByRole("button", { name: /兆候について聞く/ })).toBeNull()
  })

  it("兆候が0件のモジュールでは出ない", async () => {
    const quiet = box({ signCount: { total: 0, byKind: {} } })
    const view = viewOf([quiet])
    await openLayer(view, "兆候")
    select(quiet, view)

    await screen.findByText("このモジュールに兆候は無い")
    expect(screen.queryByRole("button", { name: /兆候について聞く/ })).toBeNull()
  })

  it("他のレイヤーでは出ない", async () => {
    const view = viewOf([SIGNED])
    await openLayer(view, "理由")
    select(SIGNED, view)

    await screen.findByText("決定の記録")
    expect(screen.queryByRole("button", { name: /兆候について聞く/ })).toBeNull()
  })

  it("根拠の無い大のモジュールでも、兆候があれば出る", async () => {
    const large = box({ hasChildren: true, signCount: { total: 2, byKind: { cycle: 2 } } })
    const view = viewOf([large])
    await openLayer(view, "兆候")
    select(large, view)

    expect(await screen.findByRole("button", { name: "アルファの兆候について聞く" })).toBeTruthy()
  })
})
