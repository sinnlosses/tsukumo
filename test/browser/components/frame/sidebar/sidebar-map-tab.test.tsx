import { QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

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
import { putSession } from "../../../session-store.ts"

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
    sidebarTab: "tasks",
    unseenPointCount: 0,
  })
})

/** 地図の図を引く手続き。前回の閲覧からの変更は別の応答を持つので、図の応答を返さない。 */
function isMapViewCall(procedure: string): boolean {
  return procedure.includes("architectureMap") && !procedure.includes("changesSinceViewed")
}

function box(id: string, overrides: Partial<MapViewBox> = {}): MapViewBox {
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

const WHOLE: MapView = {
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

const SMALL: MapView = {
  level: 3,
  focus: { id: "alpha/part", title: "部品の箱", summary: "親の役割", level: 2 },
  boxes: [box("alpha/part/leaf", { title: "葉の箱", level: 3, hasChildren: false })],
  edges: [],
  intendedEdges: [],
  closedCount: 0,
  findings: [],
}

function ready(): MapViewResponse {
  return {
    kind: "ready",
    source: { producer: "架空 0.0.1", commit: "abc" },
    overview: "架空のリポジトリの概要",
    view: WHOLE,
  }
}

function renderSidebar(reply: RpcStubReply, stateOverrides = {}): void {
  fetchStub = stubRpcFetch((call) => (isMapViewCall(call.procedure) ? reply : rpcError(500)))
  putSession({ ...INITIAL_SESSION_STATE, ...stateOverrides })
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <Sidebar />
    </QueryClientProvider>,
  )
}

describe("Sidebar の地図のタブ", () => {
  it("地図が無いときはタブの列を出さない", async () => {
    renderSidebar(rpcOutput({ kind: "absent" }))

    await waitFor(() => {
      expect(fetchStub?.calls().some((call) => call.procedure.includes("architectureMap"))).toBe(
        true,
      )
    })
    expect(screen.queryByRole("tablist")).toBeNull()
    expect(screen.getByRole("region", { name: "タスク" })).toBeTruthy()
  })

  it("地図の手続きが失敗してもタブの列を出さない", () => {
    renderSidebar(rpcError(500))

    expect(screen.queryByRole("tablist")).toBeNull()
  })

  it.each([
    ["newer-version", "新しい版"],
    ["not-json", "JSON ではありません"],
  ] as const)("読めない理由 %s は、地図のタブに理由の1行だけを出す", async (reason, text) => {
    renderSidebar(rpcOutput({ kind: "unreadable", reason }))

    fireEvent.click(await screen.findByRole("tab", { name: "地図" }))

    expect((await screen.findByText(new RegExp(text))).tagName).toBe("P")
    expect(screen.queryByRole("button", { name: "広げる" })).toBeNull()
  })

  it("雑談中はタブの列を出さない", async () => {
    renderSidebar(rpcOutput(ready()), { chatMode: true })

    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.queryByRole("tablist")).toBeNull()
  })

  it("タスクのタブで探す欄に打った字は、地図のタブへ替えて戻っても残る", async () => {
    renderSidebar(rpcOutput(ready()))
    const search = screen.getByRole("combobox", { name: "タスクを探す" })
    fireEvent.change(search, { target: { value: "架空の語" } })

    fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
    fireEvent.click(screen.getByRole("tab", { name: "タスク" }))

    const back = screen.getByRole("combobox", { name: "タスクを探す" })
    expect(back instanceof HTMLInputElement && back.value).toBe("架空の語")
  })

  it("何も選ばないとリポジトリの概要を出し、決定の記録の語は出さない", async () => {
    renderSidebar(rpcOutput(ready()))

    fireEvent.click(await screen.findByRole("tab", { name: "地図" }))

    expect(await screen.findByText("架空のリポジトリの概要")).toBeTruthy()
    expect(screen.getByRole("button", { name: "広げる" })).toBeTruthy()
  })

  it("レイヤーの切り替えは「広げる」と並んで3つあり、初めは構造。地図のタブで替えると広げた地図の状態も同じになる", async () => {
    renderSidebar(rpcOutput(ready()))
    fireEvent.click(await screen.findByRole("tab", { name: "地図" }))

    const group = await screen.findByRole("radiogroup", { name: "レイヤー" })
    expect(
      Array.from(group.querySelectorAll("[role='radio']"), (radio) => radio.textContent),
    ).toEqual(["構造", "理由", "変化"])
    expect(screen.getByRole("radio", { name: "構造" }).getAttribute("aria-checked")).toBe("true")
    expect(group.parentElement?.parentElement).toBe(
      screen.getByRole("button", { name: "広げる" }).parentElement,
    )

    fireEvent.click(screen.getByRole("radio", { name: "変化" }))

    expect(useArchitectureMapSelection.getState().layer).toBe("change")
    expect(screen.getByRole("radio", { name: "変化" }).getAttribute("aria-checked")).toBe("true")
  })

  it("箱を選んでも外しても、レイヤーは変わらない", async () => {
    renderSidebar(rpcOutput(ready()))
    fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
    fireEvent.click(await screen.findByRole("radio", { name: "理由" }))

    fireEvent.click(await screen.findByRole("button", { name: "アルファ" }))
    expect(useArchitectureMapSelection.getState().layer).toBe("reason")
    act(() => {
      useArchitectureMapSelection.getState().clearSelection()
    })

    expect(useArchitectureMapSelection.getState().layer).toBe("reason")
  })

  it("ミニマップで箱を押すと役割・目的・概要・置き場・用語・つながりが出て、adr の字は出ない", async () => {
    renderSidebar(rpcOutput(ready()))
    fireEvent.click(await screen.findByRole("tab", { name: "地図" }))

    fireEvent.click(await screen.findByRole("button", { name: "アルファ" }))

    const text = screen.getByRole("region", { name: "アルファの説明" }).textContent
    expect(text).toContain("架空の受け持ち")
    expect(text).toContain("架空の理由")
    expect(text).toContain("架空の概要の文")
    expect(text).toContain("src/alpha/**")
    expect(text).toContain("架空の用語")
    expect(text).toContain("依存先（import 数）")
    expect(text).toContain("ベータ4")
    expect(text).toContain("依存元（import 数）")
    expect(text).toContain("なし")
    expect(text).not.toContain("0001-架空")
  })

  it("つながりは向きで分かれて多い順に並び、4件目からは「ほか n モジュール」を押すと出る", async () => {
    const others = ["p", "q", "r", "s", "t"].map((id) => box(id, { title: `相手${id}` }))
    const counts = [2, 9, 5, 7, 1]
    fetchStub = stubRpcFetch((call) =>
      isMapViewCall(call.procedure)
        ? rpcOutput({
            ...ready(),
            view: {
              ...WHOLE,
              boxes: [box("alpha", { title: "アルファ" }), ...others],
              edges: [
                ...others.map((other, index) => ({
                  from: "alpha",
                  to: other.id,
                  count: counts[index] ?? 0,
                  undeclared: false,
                })),
                { from: "p", to: "alpha", count: 3, undeclared: false },
              ],
            },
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
    fireEvent.click(await screen.findByRole("button", { name: "アルファ" }))

    const region = screen.getByRole("region", { name: "アルファの説明" })
    const items = () => Array.from(region.querySelectorAll("li")).map((li) => li.textContent)
    expect(items()).toEqual(["相手q9", "相手s7", "相手r5", "相手p3"])
    expect(region.textContent).not.toContain("相手t1")

    fireEvent.click(screen.getByRole("button", { name: "ほか 2 モジュール" }))
    expect(items()).toEqual(["相手q9", "相手s7", "相手r5", "相手p2", "相手t1", "相手p3"])
  })

  describe("ファイル数と子モジュール数の札", () => {
    async function descriptionOf(overrides: Partial<MapViewBox>): Promise<string> {
      renderSidebar(
        rpcOutput({
          ...ready(),
          view: { ...WHOLE, boxes: [box("alpha", { title: "アルファ", ...overrides })] },
        }),
      )
      fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
      fireEvent.click(await screen.findByRole("button", { name: "アルファ" }))
      return screen.getByRole("region", { name: "アルファの説明" }).textContent
    }

    it("数があると「1,032 files」と「子モジュール 18」が出る", async () => {
      const text = await descriptionOf({ fileCount: 1032, childCount: 18 })

      expect(text).toContain("1,032 files")
      expect(text).toContain("子モジュール 18")
    })

    it("子が 0 の箱は子モジュールの札を出さない", async () => {
      const text = await descriptionOf({ fileCount: 5, childCount: 0, hasChildren: false })

      expect(text).toContain("5 files")
      expect(text).not.toContain("子モジュール")
    })

    it("外の世界の箱は札を出さない", async () => {
      const text = await descriptionOf({ external: true, fileCount: 5, childCount: 3 })

      expect(text).not.toContain("files")
      expect(text).not.toContain("子モジュール")
    })
  })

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

  describe("エントリポイントの節", () => {
    it("入口のある箱は末尾の2区切りの字が並び、行を押すと全パスで host.openFile を1回送る", async () => {
      const sent: unknown[] = []
      fetchStub = stubRpcFetch((call) =>
        isMapViewCall(call.procedure)
          ? rpcOutput({
              ...ready(),
              view: {
                ...WHOLE,
                boxes: [
                  box("alpha", {
                    title: "アルファ",
                    entrypoints: ["src/alpha/view/view.tsx", "src/alpha/index.ts"],
                  }),
                ],
              },
            })
          : rpcError(500),
      )
      putSession({ ...INITIAL_SESSION_STATE }, (command) => {
        if (command.procedure === "host.openFile") {
          sent.push(command.path)
        }
      })
      render(
        <QueryClientProvider client={createTestQueryClient()}>
          <Sidebar />
        </QueryClientProvider>,
      )
      fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
      fireEvent.click(await screen.findByRole("button", { name: "アルファ" }))

      const region = screen.getByRole("region", { name: "アルファの説明" })
      expect(region.textContent).toContain("エントリポイント")
      expect(screen.getByRole("button", { name: "alpha/index.ts" })).toBeTruthy()
      fireEvent.click(screen.getByRole("button", { name: "view/view.tsx" }))

      await waitFor(() => {
        expect(sent).toEqual(["src/alpha/view/view.tsx"])
      })
    })

    it("入口の無い箱には節を出さない", async () => {
      renderSidebar(
        rpcOutput({ ...ready(), view: { ...WHOLE, boxes: [box("alpha", { title: "アルファ" })] } }),
      )
      fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
      fireEvent.click(await screen.findByRole("button", { name: "アルファ" }))

      expect(screen.getByRole("region", { name: "アルファの説明" }).textContent).not.toContain(
        "エントリポイント",
      )
    })
  })

  it("ADR の節に番号と題が並び、行を押すとそのパスで host.openFile を1回送る", async () => {
    const sent: unknown[] = []
    fetchStub = stubRpcFetch((call) =>
      isMapViewCall(call.procedure)
        ? rpcOutput({
            ...ready(),
            view: {
              ...WHOLE,
              boxes: [
                box("alpha", {
                  title: "アルファ",
                  adrs: [
                    { path: "notes/0001-a.txt", number: "0001", title: "架空の第1の決定" },
                    { path: "notes/9-b.txt", title: "notes/9-b.txt" },
                  ],
                }),
              ],
            },
          })
        : rpcError(500),
    )
    putSession({ ...INITIAL_SESSION_STATE }, (command) => {
      if (command.procedure === "host.openFile") {
        sent.push(command.path)
      }
    })
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <Sidebar />
      </QueryClientProvider>,
    )
    fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
    fireEvent.click(await screen.findByRole("button", { name: "アルファ" }))
    fireEvent.click(screen.getByRole("radio", { name: "理由" }))

    const region = screen.getByRole("region", { name: "アルファの説明" })
    expect(region.textContent).toContain("決定の記録")
    expect(screen.getByRole("button", { name: "notes/9-b.txt" })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "0001 架空の第1の決定" }))

    await waitFor(() => {
      expect(sent).toEqual(["notes/0001-a.txt"])
    })
  })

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

  it("パスは畳んだ1件を出し、3件を超える箱は「ほか n 件」を押すと全部が出る", async () => {
    const many = ["a/**", "b/**", "c/**", "d/**", "e/**"]
    fetchStub = stubRpcFetch((call) =>
      isMapViewCall(call.procedure)
        ? rpcOutput({
            ...ready(),
            view: {
              ...WHOLE,
              boxes: [
                box("alpha", {
                  title: "アルファ",
                  paths: ["src/alpha/a/*"],
                  foldedPaths: ["src/alpha/**"],
                }),
                box("beta", { title: "ベータ", paths: many, foldedPaths: many }),
              ],
            },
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

    fireEvent.click(await screen.findByRole("button", { name: "アルファ" }))
    const alpha = screen.getByRole("region", { name: "アルファの説明" }).textContent
    expect(alpha).toContain("パス")
    expect(alpha).toContain("src/alpha/**")
    expect(alpha).not.toContain("src/alpha/a/*")

    fireEvent.click(screen.getByRole("button", { name: "ベータ" }))
    expect(screen.getByRole("region", { name: "ベータの説明" }).textContent).not.toContain("d/**")
    fireEvent.click(screen.getByRole("button", { name: "ほか 2 件" }))
    expect(screen.getByRole("region", { name: "ベータの説明" }).textContent).toContain("e/**")
  })

  it("会話で小の箱を指すと、ミニマップが親の図に替わり、触れている箱に data-lit が付く", async () => {
    renderSidebar(rpcOutput(ready()))
    fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
    const leaf = SMALL.boxes[0]
    if (leaf === undefined) {
      throw new Error("小の箱が無い")
    }

    act(() => {
      useArchitectureMapSelection.getState().pointBox(leaf, SMALL)
      useArchitectureMapSelection.getState().setLit(leaf.id)
    })

    const node = await screen.findByRole("button", { name: "葉の箱" })
    expect(node.getAttribute("data-lit")).toBe("true")
    expect(screen.queryByRole("button", { name: "アルファ" })).toBeNull()
  })

  it("何も選んでいないとき、図に無い小の箱のバッジに触れると親の図に替わって data-lit が付き、離れると戻る", async () => {
    renderSidebar(rpcOutput(ready()))
    fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
    const leaf = SMALL.boxes[0]
    if (leaf === undefined) {
      throw new Error("小の箱が無い")
    }

    act(() => {
      useArchitectureMapSelection.getState().setLit(leaf.id)
      useArchitectureMapSelection.getState().setLitView(leaf.id, SMALL)
    })

    const node = await screen.findByRole("button", { name: "葉の箱" })
    expect(node.getAttribute("data-lit")).toBe("true")
    expect(useArchitectureMapSelection.getState().selected).toBeUndefined()
    expect(useArchitectureMapSelection.getState().unseenPointCount).toBe(0)

    act(() => {
      useArchitectureMapSelection.getState().clearLit()
    })
    expect(await screen.findByRole("button", { name: "アルファ" })).toBeTruthy()
  })

  it("タスクのタブで箱を指されると、タブは替わらず地図のタブに点と件数が付き、開くと消える", async () => {
    renderSidebar(rpcOutput(ready()))
    const mapTab = await screen.findByRole("tab", { name: "地図" })
    const alpha = WHOLE.boxes[0]
    if (alpha === undefined) {
      throw new Error("箱が無い")
    }

    act(() => {
      useArchitectureMapSelection.getState().pointBox(alpha, WHOLE)
    })

    expect(screen.getByRole("tab", { name: /タスク/ }).getAttribute("aria-selected")).toBe("true")
    expect(screen.getByTestId("sidebar-map-tab-point").textContent).toBe("1")
    fireEvent.click(mapTab)
    expect(screen.queryByTestId("sidebar-map-tab-point")).toBeNull()
    expect(useArchitectureMapSelection.getState().unseenPointCount).toBe(0)
  })

  it("地図のタブを開いているあいだに指されても件数は増えない", async () => {
    renderSidebar(rpcOutput(ready()))
    fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
    const alpha = WHOLE.boxes[0]
    if (alpha === undefined) {
      throw new Error("箱が無い")
    }

    act(() => {
      useArchitectureMapSelection.getState().pointBox(alpha, WHOLE)
    })

    expect(useArchitectureMapSelection.getState().unseenPointCount).toBe(0)
  })

  it("小の箱を選ぶと、親の箱の名前と summary が添えられる", async () => {
    renderSidebar(rpcOutput(ready()))
    fireEvent.click(await screen.findByRole("tab", { name: "地図" }))
    const leaf = SMALL.boxes[0]
    if (leaf === undefined) {
      throw new Error("小の箱が無い")
    }

    useArchitectureMapSelection.getState().selectBox({ box: leaf, view: SMALL, by: "screen" })

    const text = (await screen.findByRole("region", { name: "葉の箱の説明" })).textContent
    expect(text).toContain("部品の箱")
    expect(text).toContain("親の役割")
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
      fetchStub = stubRpcFetch((call) => {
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
      return fetchStub?.calls().filter((call) => call.procedure === procedure).length ?? 0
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
