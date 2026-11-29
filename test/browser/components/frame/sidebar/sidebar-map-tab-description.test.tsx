import { act, fireEvent, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { useArchitectureMapSelection } from "../../../../../src/browser/features/architecture-map/architecture-map-selection.ts"
import type { MapView, MapViewBox } from "../../../../../src/shared/architecture-map/map-view.ts"
import { rpcOutput } from "../../../rpc-fetch-stub.ts"
import {
  SMALL,
  WHOLE,
  box,
  ready,
  registerMapTabCleanup,
  renderSidebar,
} from "./sidebar-map-tab-fixture.tsx"

registerMapTabCleanup()

describe("Sidebar の地図のタブ", () => {
  describe("レイヤーごとの説明の枠", () => {
    const ADR = { path: "notes/0001-a.txt", number: "0001", title: "架空の第1の決定" }

    async function openWith(whole: MapView, layer: string, picked?: SelectedBoxArg): Promise<void> {
      renderSidebar(rpcOutput({ ...ready(), view: whole }))
      fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
      await screen.findByRole("radiogroup", { name: "レイヤー" })
      if (picked !== undefined) {
        act(() => {
          useArchitectureMapSelection.getState().selectBox({ ...picked, by: "screen" })
        })
      }
      fireEvent.click(screen.getByRole("radio", { name: layer }))
    }

    type SelectedBoxArg = { readonly box: MapViewBox; readonly view: MapView }

    const WITH_RECORDS: MapView = {
      ...WHOLE,
      boxes: [
        box("alpha", {
          title: "アルファ",
          summary: "架空の受け持ち",
          purpose: "架空の理由",
          overview: "架空の概要の文",
          adrs: [ADR],
          changeFrequency: { commitCount: 7 },
        }),
        box("beta", { title: "ベータ" }),
        box("outer", {
          title: "外の箱",
          external: true,
          adrs: [{ path: "n/2.txt", number: "0002", title: "外の決定" }],
        }),
      ],
    }

    it("構造では決定の記録と変更頻度が出ず、理由と変化では概要と依存先が出ないが役割と目的は出る", async () => {
      const alpha = WITH_RECORDS.boxes[0]
      if (alpha === undefined) {
        throw new Error("alpha が無い")
      }
      await openWith(WITH_RECORDS, "構造", { box: alpha, view: WITH_RECORDS })
      const region = () => screen.getByRole("region", { name: "アルファの説明" }).textContent
      expect(region()).toContain("架空の概要の文")
      expect(region()).not.toContain("決定の記録")
      expect(region()).not.toContain("変更頻度")

      for (const layer of ["理由", "変化"]) {
        fireEvent.click(screen.getByRole("radio", { name: layer }))
        expect(region()).toContain("架空の受け持ち")
        expect(region()).toContain("架空の理由")
        expect(region()).not.toContain("架空の概要の文")
        expect(region()).not.toContain("依存先")
      }
    })

    it("記録の無い中のモジュールは、その旨と親の記録を出す。小のモジュールでは親の記録を出さない", async () => {
      const inside: MapView = {
        level: 2,
        focus: { id: "alpha", title: "アルファ", level: 1 },
        boxes: [box("alpha/one", { title: "内側", level: 2 })],
        edges: [],
        intendedEdges: [],
        closedCount: 0,
        findings: [],
      }
      const medium = inside.boxes[0]
      const small = SMALL.boxes[0]
      if (medium === undefined || small === undefined) {
        throw new Error("箱が無い")
      }
      await openWith(WITH_RECORDS, "理由", { box: medium, view: inside })

      const text = screen.getByRole("region", { name: "内側の説明" }).textContent
      expect(text).toContain("このモジュールを名指す記録は無い")
      expect(text).toContain("親のアルファの決定の記録")
      expect(screen.getByRole("button", { name: "0001 架空の第1の決定" })).toBeTruthy()

      act(() => {
        useArchitectureMapSelection.getState().selectBox({ box: small, view: SMALL, by: "screen" })
      })
      const smallText = screen.getByRole("region", { name: "葉の箱の説明" }).textContent
      expect(smallText).toContain("このモジュールを名指す記録は無い")
      expect(smallText).not.toContain("親の部品の箱の決定の記録")
      expect(smallText).not.toContain("決定の記録のあるモジュール")
    })

    it("意図したつながりは、理由のある行と、理由の無い本数を出す", async () => {
      const view: MapView = {
        ...WHOLE,
        boxes: [
          box("alpha", { title: "アルファ" }),
          box("beta", { title: "ベータ" }),
          box("gamma", { title: "ガンマ" }),
        ],
        intendedEdges: [
          { from: "alpha", to: "beta", reason: "SDK", origin: "definition" },
          { from: "gamma", to: "alpha", reason: "読み込み", origin: "definition" },
          { from: "alpha", to: "gamma", origin: "server-feature-edge:規則名" },
          { from: "beta", to: "gamma" },
        ],
      }
      const alpha = view.boxes[0]
      if (alpha === undefined) {
        throw new Error("alpha が無い")
      }
      await openWith(view, "理由", { box: alpha, view })

      const text = screen.getByRole("region", { name: "アルファの説明" }).textContent
      expect(text).toContain("意図したつながり")
      expect(text).toContain("→ ベータSDK定義")
      expect(text).toContain("← ガンマ読み込み定義")
      expect(text).toContain("ほか server-feature-edge:規則名 1本")
    })

    it("何も選ばない理由は、記録のあるモジュールを外部でないものから番号つきで出す", async () => {
      await openWith(WITH_RECORDS, "理由")

      const text = screen.getByRole("region", { name: "リポジトリの概要" }).textContent
      expect(text).toContain("決定の記録のあるモジュール")
      expect(text).toContain("アルファ0001")
      expect(text).toContain("外の箱0002")
      expect(text.indexOf("アルファ0001")).toBeLessThan(text.indexOf("外の箱0002"))
      expect(text).not.toContain("ベータ")
    })
  })
})
