import { QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { Sidebar } from "../../../../../src/browser/components/frame/sidebar/sidebar.tsx"
import { useArchitectureMapSelection } from "../../../../../src/browser/features/architecture-map/architecture-map-selection.ts"
import type { MapView, MapViewBox } from "../../../../../src/shared/architecture-map/map-view.ts"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { createTestQueryClient } from "../../../query-client.tsx"
import { rpcError, rpcOutput } from "../../../rpc-fetch-stub.ts"
import { putSession } from "../../../session-store.ts"
import {
  WHOLE,
  box,
  currentFetchStub,
  ready,
  registerMapTabCleanup,
  renderSidebar,
  stubFetch,
} from "./sidebar-map-tab-fixture.tsx"

registerMapTabCleanup()

describe("Sidebar の地図のタブ", () => {
  describe("変更頻度（30日）の節", () => {
    async function descriptionOf(overrides: Partial<MapViewBox>): Promise<string> {
      renderSidebar(
        rpcOutput({
          ...ready(),
          view: { ...WHOLE, boxes: [box("alpha", { title: "アルファ", ...overrides })] },
        }),
      )
      fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
      fireEvent.click(await screen.findByRole("button", { name: "アルファ" }))
      fireEvent.click(screen.getByRole("radio", { name: "変化" }))
      return screen.getByRole("region", { name: "アルファの説明" }).textContent
    }

    it("構造では変更頻度の節が出ない", async () => {
      renderSidebar(
        rpcOutput({
          ...ready(),
          view: {
            ...WHOLE,
            boxes: [box("alpha", { title: "アルファ", changeFrequency: { commitCount: 9 } })],
          },
        }),
      )
      fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
      fireEvent.click(await screen.findByRole("button", { name: "アルファ" }))

      expect(screen.getByRole("region", { name: "アルファの説明" }).textContent).not.toContain(
        "変更頻度",
      )
    })

    it("commits の数と最終更新の日が出る", async () => {
      const text = await descriptionOf({
        changeFrequency: { commitCount: 255, lastChangedOn: "2026-11-25" },
      })

      expect(text).toContain("変更頻度（30日）")
      expect(text).toContain("commits")
      expect(text).toContain("255件")
      expect(text).toContain("最終更新")
      expect(text).toContain("2026-11-25")
    })

    it("0 件では「0件」だけが出て最終更新は出ない", async () => {
      const text = await descriptionOf({ changeFrequency: { commitCount: 0 } })

      expect(text).toContain("0件")
      expect(text).not.toContain("最終更新")
    })

    it("数えられなかった箱には節を出さない", async () => {
      expect(await descriptionOf({})).not.toContain("変更頻度")
    })

    it("外の世界の箱は件数を出さず「集計の外」の1行だけを出す", async () => {
      const text = await descriptionOf({ external: true, changeFrequency: { commitCount: 3 } })

      expect(text).toContain("外部のモジュールは集計の外")
      expect(text).not.toContain("commits")
    })

    it("この図での順は、同じ縮尺で外部でなく集計のある相手の中で数える", async () => {
      renderSidebar(
        rpcOutput({
          ...ready(),
          view: {
            ...WHOLE,
            boxes: [
              box("alpha", { title: "アルファ", changeFrequency: { commitCount: 5 } }),
              box("beta", { title: "ベータ", changeFrequency: { commitCount: 9 } }),
              box("gamma", { title: "ガンマ", changeFrequency: { commitCount: 1 } }),
              box("ext", { title: "外", external: true }),
              box("none", { title: "未集計" }),
            ],
          },
        }),
      )
      fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
      fireEvent.click(await screen.findByRole("button", { name: "アルファ" }))
      fireEvent.click(screen.getByRole("radio", { name: "変化" }))

      const text = screen.getByRole("region", { name: "アルファの説明" }).textContent
      expect(text).toContain("この図での順3モジュール中 2番目")
    })

    it("何も選ばないと、集計のあるモジュールを commits の多い順に出す", async () => {
      renderSidebar(
        rpcOutput({
          ...ready(),
          view: {
            ...WHOLE,
            boxes: [
              box("alpha", { title: "アルファ", changeFrequency: { commitCount: 5 } }),
              box("beta", { title: "ベータ", changeFrequency: { commitCount: 9 } }),
              box("none", { title: "未集計" }),
            ],
          },
        }),
      )
      fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
      fireEvent.click(await screen.findByRole("radio", { name: "変化" }))

      const text = screen.getByRole("region", { name: "リポジトリの概要" }).textContent
      expect(text).toContain("変更の多い順（30日の commits）")
      expect(text.indexOf("ベータ9件")).toBeLessThan(text.indexOf("アルファ5件"))
      expect(text).not.toContain("未集計")
      expect(text).not.toContain("架空のリポジトリの概要")
    })
  })

  describe("前回の閲覧からの変更", () => {
    const FREQUENT: MapView = {
      ...WHOLE,
      boxes: [
        box("alpha", { title: "アルファ", changeFrequency: { commitCount: 40 } }),
        box("beta", { title: "ベータ", changeFrequency: { commitCount: 8 } }),
      ],
    }

    function renderWithChanges(
      changes: unknown = { kind: "ready", modules: [{ id: "alpha", commitCount: 3 }] },
    ): void {
      stubFetch((call) => {
        if (call.procedure === "architectureMap/changesSinceViewed") {
          return rpcOutput(changes)
        }
        if (call.procedure === "architectureMap/markViewed") {
          return rpcOutput({ kind: "marked" })
        }
        return call.procedure.includes("architectureMap")
          ? rpcOutput({ ...ready(), view: FREQUENT })
          : rpcError(500)
      })
      putSession({ ...INITIAL_SESSION_STATE })
      render(
        <QueryClientProvider client={createTestQueryClient()}>
          <Sidebar />
        </QueryClientProvider>,
      )
    }

    function countOf(procedure: string): number {
      return (
        currentFetchStub()
          ?.calls()
          .filter((call) => call.procedure === procedure).length ?? 0
      )
    }

    it("地図のタブを開くと変更を引き、見ているあいだは基準を進めない", async () => {
      renderWithChanges()
      expect(countOf("architectureMap/changesSinceViewed")).toBe(0)

      fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
      await waitFor(() => {
        expect(countOf("architectureMap/changesSinceViewed")).toBe(1)
      })
      fireEvent.click(await screen.findByRole("button", { name: "アルファ" }))

      expect(countOf("architectureMap/markViewed")).toBe(0)
    })

    it("地図のタブから別のタブへ替えると基準を進める", async () => {
      renderWithChanges()
      fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
      await waitFor(() => {
        expect(countOf("architectureMap/changesSinceViewed")).toBe(1)
      })

      fireEvent.click(screen.getByRole("tab", { name: "タスク" }))

      await waitFor(() => {
        expect(countOf("architectureMap/markViewed")).toBe(1)
      })
    })

    it("広げた地図が開いているあいだは、地図のタブを離れても基準を進めない", async () => {
      renderWithChanges()
      fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
      act(() => {
        useArchitectureMapSelection.getState().expand()
      })

      fireEvent.click(screen.getByRole("tab", { name: "タスク" }))
      await new Promise((resolve) => setTimeout(resolve, 20))

      expect(countOf("architectureMap/markViewed")).toBe(0)
    })

    it("差分があると、切り替えの「変化」に変わったモジュールの数が添い、凡例の1文が差分の読み方に替わる", async () => {
      renderWithChanges()
      fireEvent.click(await screen.findByRole("tab", { name: "地図" }))

      fireEvent.click(await screen.findByRole("radio", { name: "変化 1" }))

      expect(screen.getByRole("radio", { name: "変化 1" }).textContent).toBe("変化 1")
      expect(screen.getByTestId("map-layer-legend").textContent).toContain(
        "濃いほど前回の閲覧からの commits が多い",
      )
      expect(screen.queryByTestId("map-since-viewed-notice")).toBeNull()
    })

    it("説明の枠の変化は、前回の閲覧からと変更頻度（30日）を見出しで分け、何も選ばないと変わった順に出す", async () => {
      renderWithChanges()
      fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
      fireEvent.click(await screen.findByRole("radio", { name: "変化 1" }))

      const overview = screen.getByRole("region", { name: "リポジトリの概要" })
      expect(overview.textContent).toContain("前回の閲覧から変わった順（commits）")
      expect(overview.textContent).toContain("アルファ3件")
      expect(overview.textContent).toContain("変更の多い順（30日の commits）")

      fireEvent.click(screen.getByRole("button", { name: "アルファ" }))
      const text = screen.getByRole("region", { name: "アルファの説明" }).textContent
      expect(text).toContain("前回の閲覧から")
      expect(text).toContain("3件")
      expect(text).toContain("変更頻度（30日）")
      expect(text).toContain("40件")
    })

    it("差分が無いときは、字も凡例も30日のままで、前回の閲覧からの見出しを出さない", async () => {
      renderWithChanges({ kind: "ready", modules: [] })
      fireEvent.click(await screen.findByRole("tab", { name: "地図" }))

      fireEvent.click(await screen.findByRole("radio", { name: "変化" }))

      expect(screen.getByTestId("map-layer-legend").textContent).toContain("30日の commits")
      expect(screen.getByRole("region", { name: "リポジトリの概要" }).textContent).not.toContain(
        "前回の閲覧から",
      )
    })

    it.each([
      ["no-base", "初めての閲覧"],
      ["not-ancestor", "比べられない"],
    ] as const)(
      "基準と比べられないとき（%s）は差分を出さず、そのことの1行が出て、濃淡は30日のまま",
      async (reason, text) => {
        renderWithChanges({ kind: "incomparable", reason })
        fireEvent.click(await screen.findByRole("tab", { name: "地図" }))

        fireEvent.click(await screen.findByRole("radio", { name: "変化" }))

        expect(screen.getByTestId("map-since-viewed-notice").textContent).toContain(text)
        expect(screen.getByTestId("map-layer-legend").textContent).toContain("30日の commits")
        expect(screen.getByRole("region", { name: "リポジトリの概要" }).textContent).not.toContain(
          "前回の閲覧から",
        )
      },
    )
  })
})
