import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach } from "vitest"

import { Sidebar } from "../../../../../src/browser/components/frame/sidebar/sidebar.tsx"
import { useArchitectureMapSelection } from "../../../../../src/browser/features/architecture-map/architecture-map-selection.ts"
import type {
  MapView,
  MapViewBox,
  MapViewResponse,
} from "../../../../../src/shared/architecture-map/map-view.ts"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { createTestQueryClient } from "../../../query-client.tsx"
import {
  rpcError,
  rpcOutput,
  stubRpcFetch,
  type RpcFetchStub,
  type RpcStubReply,
} from "../../../rpc-fetch-stub.ts"
import { putSession, type CommandSpy } from "../../../session-store.ts"

let fetchStub: RpcFetchStub | undefined = undefined

/** 地図のタブのテストファイルの先頭で1回呼ぶ。各テストのあとに描画と選択の状態を戻す。 */
export function registerMapTabCleanup(): void {
  afterEach(() => {
    cleanup()
    fetchStub?.restore()
    fetchStub = undefined
    useArchitectureMapSelection.setState({
      selected: undefined,
      lit: undefined,
      expanded: false,
      layer: "structure",
      sidebarTab: "tasks",
      unseenPointCount: 0,
    })
  })
}

export function currentFetchStub(): RpcFetchStub | undefined {
  return fetchStub
}

export function stubFetch(handler: Parameters<typeof stubRpcFetch>[0]): void {
  fetchStub = stubRpcFetch(handler)
}

/** 地図の図を引く手続き。前回の閲覧からの変更は別の応答を持つので、図の応答を返さない。 */
export function isMapViewCall(procedure: string): boolean {
  return procedure.includes("architectureMap") && !procedure.includes("changesSinceViewed")
}

export function box(id: string, overrides: Partial<MapViewBox> = {}): MapViewBox {
  return {
    id,
    title: id,
    level: 1,
    external: false,
    hasChildren: true,
    paths: [],
    problems: [],
    ...overrides,
  }
}

export const WHOLE: MapView = {
  level: 1,
  boxes: [
    box("alpha", {
      title: "アルファ",
      summary: "架空の受け持ち",
      purpose: "架空の理由",
      overview: "架空の概要の文",
      paths: ["src/alpha/**"],
      links: { terms: ["架空の用語"], adr: ["0001-架空"] },
    }),
    box("beta", { title: "ベータ" }),
  ],
  edges: [{ from: "alpha", to: "beta", count: 4, undeclared: false }],
  intendedEdges: [],
  closedCount: 0,
  findings: [],
}

export const SMALL: MapView = {
  level: 3,
  focus: { id: "alpha/part", title: "部品の箱", summary: "親の役割", level: 2 },
  boxes: [box("alpha/part/leaf", { title: "葉の箱", level: 3, hasChildren: false })],
  edges: [],
  intendedEdges: [],
  closedCount: 0,
  findings: [],
}

export function ready(): MapViewResponse {
  return {
    kind: "ready",
    source: { producer: "架空 0.0.1", commit: "abc" },
    overview: "架空のリポジトリの概要",
    view: WHOLE,
  }
}

export function renderMapView(view: MapView, onCommand?: CommandSpy): void {
  fetchStub = stubRpcFetch((call) =>
    isMapViewCall(call.procedure) ? rpcOutput({ ...ready(), view }) : rpcError(500),
  )
  putSession({ ...INITIAL_SESSION_STATE }, onCommand)
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <Sidebar />
    </QueryClientProvider>,
  )
}

export function recordOpenFile(sent: unknown[]): CommandSpy {
  return (command) => {
    if (command.procedure === "host.openFile") {
      sent.push(command.path)
    }
  }
}

export async function openLayer(view: MapView, layer: string): Promise<void> {
  renderMapView(view)
  fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
  fireEvent.click(await screen.findByRole("radio", { name: layer }))
}

/** 地図のタブを開き、箱 `title` を押して、その説明の枠の字を返す。 */
export async function describeBox(
  view: MapView,
  title: string,
  onCommand?: CommandSpy,
): Promise<string> {
  renderMapView(view, onCommand)
  fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
  fireEvent.click(await screen.findByRole("button", { name: title }))
  return screen.getByRole("region", { name: `${title}の説明` }).textContent
}

export function renderSidebar(reply: RpcStubReply, stateOverrides = {}): void {
  fetchStub = stubRpcFetch((call) => (isMapViewCall(call.procedure) ? reply : rpcError(500)))
  putSession({ ...INITIAL_SESSION_STATE, ...stateOverrides })
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <Sidebar />
    </QueryClientProvider>,
  )
}
