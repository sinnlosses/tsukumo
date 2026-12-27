import { QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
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

const OTHER_IDS = ["gamma", "delta", "epsilon", "zeta"]

/** alpha と beta のどちらにも、依存先と依存元が4件ずつある図。 */
const CONNECTED: MapView = {
  ...WHOLE,
  boxes: ["alpha", "beta", ...OTHER_IDS].map((id) => ({
    id,
    title: id,
    level: 1,
    external: false,
    hasChildren: false,
    paths: [`src/${id}`],
    problems: [],
  })),
  edges: ["alpha", "beta"].flatMap((id) =>
    OTHER_IDS.flatMap((other) => [
      { from: id, to: other, count: 1, undeclared: false },
      { from: other, to: id, count: 1, undeclared: false },
    ]),
  ),
}

describe("ArchitectureMapPanel の依存先と依存元", () => {
  it("開いたあとに別の箱を選ぶと、両方の一覧が畳まれた状態から始まる", async () => {
    fetchStub = stubRpcFetch((call) =>
      call.procedure === "architectureMap/changesSinceViewed"
        ? rpcOutput({ kind: "ready", modules: [] })
        : rpcOutput({
            kind: "ready",
            source: { producer: "架空 0.0.1", commit: "abc" },
            view: CONNECTED,
          }),
    )
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <ArchitectureMapPanel />
      </QueryClientProvider>,
    )
    await screen.findByRole("radiogroup", { name: "レイヤー" })
    const select = (id: string): void => {
      const box = CONNECTED.boxes.find((candidate) => candidate.id === id)
      if (box === undefined) {
        throw new Error(`箱が無い: ${id}`)
      }
      act(() => {
        useArchitectureMapSelection.getState().selectBox({ box, view: CONNECTED, by: "screen" })
      })
    }

    select("alpha")
    for (const more of screen.getAllByRole("button", { name: "ほか 1 モジュール" })) {
      fireEvent.click(more)
    }
    expect(screen.queryByRole("button", { name: "ほか 1 モジュール" })).toBeNull()

    select("beta")
    expect(screen.getAllByRole("button", { name: "ほか 1 モジュール" })).toHaveLength(2)
    expect(screen.getByText("src/beta")).toBeTruthy()
    expect(screen.queryByText("src/alpha")).toBeNull()
  })
})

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
