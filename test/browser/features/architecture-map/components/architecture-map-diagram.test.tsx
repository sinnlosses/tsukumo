import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { ArchitectureMapDiagram } from "../../../../../src/browser/features/architecture-map/components/architecture-map-diagram.tsx"
import type { MapView, MapViewBox } from "../../../../../src/shared/architecture-map/map-view.ts"
import { mapViewBox } from "../../../../fixture/map-view-box.ts"

afterEach(() => {
  cleanup()
})

const VIEW: MapView = {
  level: 1,
  boxes: [
    {
      id: "a",
      title: "画面",
      summary: "見せる",
      level: 1,
      external: false,
      hasChildren: true,
      paths: [],
      place: { column: 0, row: 0 },
      problems: [],
    },
    {
      id: "b",
      title: "手続き",
      summary: "受ける",
      level: 1,
      external: false,
      hasChildren: false,
      paths: [],
      place: { column: 1, row: 0 },
      problems: ["undeclared-edge"],
    },
  ],
  edges: [{ from: "a", to: "b", count: 7, undeclared: true }],
  intendedEdges: [{ from: "b", to: "a", label: "返す" }],
  closedCount: 0,
  findings: [],
}

describe("ArchitectureMapDiagram", () => {
  it("箱の数・エッジの数・本数とラベルが応答と一致し、summary を1行出す", () => {
    const { container } = render(
      <ArchitectureMapDiagram view={VIEW} form="full" selectedId="b" onSelect={() => undefined} />,
    )

    expect(container.querySelectorAll("[data-box]")).toHaveLength(2)
    expect(container.querySelectorAll("[data-edge]")).toHaveLength(2)
    expect(screen.getByText("7")).toBeTruthy()
    expect(screen.getByText("返す")).toBeTruthy()
    expect(screen.getByText("見せる")).toBeTruthy()
  })

  it("小さく描く形は summary と数を出さない", () => {
    render(<ArchitectureMapDiagram view={VIEW} form="mini" onSelect={() => undefined} />)

    expect(screen.queryByText("見せる")).toBeNull()
    expect(screen.queryByText("7")).toBeNull()
  })

  it.each([
    { name: "上限ちょうどの名前は切らない", title: "あ".repeat(11), shown: "あ".repeat(11) },
    {
      name: "上限を超える名前は「…」を含めて上限の字数にする",
      title: "あ".repeat(12),
      shown: `${"あ".repeat(10)}…`,
    },
  ])("小さく描く形は、$name", ({ title, shown }) => {
    const view = { ...VIEW, boxes: VIEW.boxes.map((entry) => ({ ...entry, title })).slice(0, 1) }
    const { container } = render(
      <ArchitectureMapDiagram view={view} form="mini" onSelect={() => undefined} />,
    )

    expect(container.querySelector("[data-box='a'] text")?.textContent).toBe(shown)
  })

  it("changes を渡すと、箱に data-change と件数の字が付き、入っていない箱は none になる", () => {
    const changes = new Map([["a", { added: 2, other: 0 }]])
    const { container } = render(
      <ArchitectureMapDiagram
        view={VIEW}
        form="mini"
        changes={changes}
        onSelect={() => undefined}
      />,
    )

    expect(container.querySelector("[data-box='a']")?.getAttribute("data-change")).toBe("added")
    expect(container.querySelector("[data-box='b']")?.getAttribute("data-change")).toBe("none")
    expect(screen.getByText("+2")).toBeTruthy()
  })

  it("箱を押すとその箱を返し、選んだ箱としるしが付く", () => {
    const onSelect = vi.fn<(box: MapViewBox) => void>()
    render(<ArchitectureMapDiagram view={VIEW} form="full" selectedId="b" onSelect={onSelect} />)

    fireEvent.click(screen.getByRole("button", { name: "画面" }))

    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }))
    expect(screen.getByRole("button", { name: "手続き" }).getAttribute("data-selected")).toBe(
      "true",
    )
  })

  it("区画のある図は、箱1つの区画を区画の色の箱で、外部の区画を枠で描き、名前を2行に折る", () => {
    const laned: MapView = {
      ...VIEW,
      lanes: [
        { id: "front", title: "前", kind: "runtime" },
        { id: "back", title: "後ろ", kind: "runtime" },
        { id: "outer", title: "外部", kind: "external" },
        { id: "common", title: "共有", kind: "crosscut" },
      ],
      boxes: [
        { ...box("f", "画面"), lane: "front" },
        { ...box("b", "手続き"), lane: "back" },
        { ...box("o", "キャラクターパック"), external: true, lane: "outer" },
        { ...box("c", "共有"), lane: "common" },
      ],
      edges: [],
      intendedEdges: [],
    }
    const { container } = render(
      <ArchitectureMapDiagram view={laned} form="mini" onSelect={() => undefined} />,
    )

    expect(
      [...container.querySelectorAll("[data-lane]")].map((lane) => lane.getAttribute("data-lane")),
    ).toEqual(["outer"])
    expect(screen.getByText("外部")).toBeTruthy()
    const front = container.querySelector<SVGGElement>("[data-box='f']")
    expect(front?.getAttribute("data-lane-box")).toBe("true")
    expect(front?.style.getPropertyValue("--lane")).toBe("var(--chart-series-1)")
    expect(
      container.querySelector<SVGGElement>("[data-box='b']")?.style.getPropertyValue("--lane"),
    ).toBe("var(--chart-series-3)")
    expect(
      container.querySelector<SVGGElement>("[data-box='c']")?.style.getPropertyValue("--lane"),
    ).toBe("var(--chart-series-6)")
    expect(
      [...(container.querySelector("[data-box='o']")?.querySelectorAll("tspan") ?? [])].map(
        (line) => line.textContent,
      ),
    ).toEqual(["キャラクター", "パック"])
  })

  describe("フォーカスした図", () => {
    const focused = (lanes: MapView["lanes"]): MapView => ({
      ...VIEW,
      level: 2,
      ...(lanes === undefined ? {} : { lanes }),
      focus: { id: "back", title: "手続き", level: 1, lane: "back" },
      boxes: [
        { ...box("c1", "子"), level: 2, lane: "back", place: { column: 0, row: 0 } },
        { ...box("o", "外の箱"), lane: "outer", place: { column: 0, row: 1 } },
      ],
      edges: [],
      intendedEdges: [],
    })
    const LANES = [
      { id: "back", title: "後ろ", kind: "runtime" },
      { id: "outer", title: "外部", kind: "external" },
    ] as const

    it("区画の色の枠「〈名〉の中」で子を囲み、外の箱だけを区画の色で縁取る", () => {
      const { container } = render(
        <ArchitectureMapDiagram view={focused(LANES)} form="mini" onSelect={() => undefined} />,
      )

      const frames = container.querySelectorAll<SVGGElement>("[data-focus-frame]")
      expect(frames).toHaveLength(1)
      expect(frames[0]?.textContent).toBe("手続きの中")
      expect(frames[0]?.style.getPropertyValue("--lane")).toBe("var(--chart-series-1)")
      const outer = container.querySelector<SVGGElement>("[data-box='o']")
      expect(outer?.getAttribute("data-lane-outer")).toBe("true")
      expect(outer?.style.getPropertyValue("--lane")).toBe("var(--ink-quiet)")
      expect(container.querySelector("[data-box='c1']")?.hasAttribute("data-lane-outer")).toBe(
        false,
      )
    })

    it("区画の無い地図では枠も外の箱の縁取りも出ない", () => {
      const { container } = render(
        <ArchitectureMapDiagram view={focused(undefined)} form="mini" onSelect={() => undefined} />,
      )

      expect(container.querySelector("[data-focus-frame]")).toBeNull()
      expect(container.querySelector("[data-lane-outer]")).toBeNull()
    })
  })
})

describe("ArchitectureMapDiagram のレイヤーの濃淡", () => {
  const shadeView: MapView = {
    ...VIEW,
    boxes: [
      { ...box("a", "画面"), place: { column: 0, row: 0 }, changeFrequency: { commitCount: 9 } },
      { ...box("b", "手続き"), place: { column: 1, row: 0 }, changeFrequency: { commitCount: 4 } },
      { ...box("c", "素材"), place: { column: 2, row: 0 } },
    ],
    edges: [],
    intendedEdges: [],
  }
  const shadeOf = (container: HTMLElement, id: string) =>
    container.querySelector(`[data-box='${id}']`)?.getAttribute("data-shade")

  it("変化では量に応じた段が付き、量0は0で、図に data-shaded が付く", () => {
    const { container } = render(
      <ArchitectureMapDiagram
        view={shadeView}
        form="mini"
        layer="change"
        onSelect={() => undefined}
      />,
    )

    expect(["a", "b", "c"].map((id) => shadeOf(container, id))).toEqual(["3", "2", "0"])
    expect(screen.getByTestId("architecture-map-diagram").hasAttribute("data-shaded")).toBe(true)
  })

  it("理由では決定の記録の件数で段が付く", () => {
    const adr = { path: "a.md", title: "題" }
    const view: MapView = {
      ...shadeView,
      boxes: [
        { ...box("a", "画面"), adrs: [adr, adr, adr] },
        { ...box("b", "手続き"), adrs: [adr] },
      ],
    }
    const { container } = render(
      <ArchitectureMapDiagram view={view} form="full" layer="reason" onSelect={() => undefined} />,
    )

    expect(["a", "b"].map((id) => shadeOf(container, id))).toEqual(["3", "2"])
  })

  it("layer を渡さないときと構造のときは属性を出さない", () => {
    for (const layer of [undefined, "structure" as const]) {
      const { container, unmount } = render(
        <ArchitectureMapDiagram
          view={shadeView}
          form="mini"
          {...(layer === undefined ? {} : { layer })}
          onSelect={() => undefined}
        />,
      )

      expect(container.querySelector("[data-shade]")).toBeNull()
      expect(container.querySelector("[data-shaded]")).toBeNull()
      unmount()
    }
  })

  it("レイヤーを替えてもモジュールの矩形の位置は変わらない", () => {
    const positions = (layer: "structure" | "reason" | "change") => {
      const { container, unmount } = render(
        <ArchitectureMapDiagram
          view={shadeView}
          form="full"
          layer={layer}
          onSelect={() => undefined}
        />,
      )
      const result = [...container.querySelectorAll("[data-box] > rect")].map(
        (rect) => `${rect.getAttribute("x") ?? ""},${rect.getAttribute("y") ?? ""}`,
      )
      unmount()
      return result
    }

    const structure = positions("structure")
    expect(structure).toHaveLength(3)
    expect(positions("reason")).toEqual(structure)
    expect(positions("change")).toEqual(structure)
  })
})

describe("ArchitectureMapDiagram のモジュールの2行目", () => {
  const adr = (n: number) => ({
    path: `${String(n)}.md`,
    number: String(n),
    title: `題${String(n)}`,
  })
  const rowsView: MapView = {
    ...VIEW,
    boxes: [
      {
        ...box("a", "画面"),
        summary: "共有の状態を受け取り、会話の画面を描いてコマンドを送る",
        place: { column: 0, row: 0 },
        adrs: [adr(1), adr(2), adr(3), adr(4), adr(5), adr(6)],
        changeFrequency: { commitCount: 4, lastChangedOn: "2026-11-20" },
      },
    ],
    edges: [],
    intendedEdges: [],
  }
  const draw = (form: "full" | "mini" | "report", layer?: "structure" | "reason" | "change") =>
    render(
      <ArchitectureMapDiagram
        view={rowsView}
        form={form}
        {...(layer === undefined ? {} : { layer })}
        onSelect={() => undefined}
      />,
    )

  it("構造では役割、変化では値が出る", () => {
    const structure = draw("full", "structure")
    expect(structure.container.querySelector("[data-box='a']")?.textContent).toContain("共有の状態")
    expect(screen.queryByText("4 commits")).toBeNull()
    cleanup()

    const change = draw("full", "change")
    expect(change.container.querySelector("[data-box='a']")?.textContent).not.toContain(
      "共有の状態",
    )
    expect(screen.getByText("4 commits")).toBeTruthy()
    expect(screen.getByText("最終 2026-11-20")).toBeTruthy()
  })

  it("理由の行は矩形に入る数を超えて描かれない", () => {
    const { container } = draw("full", "reason")

    const rows = container.querySelectorAll("[data-layer-rows] tspan")
    expect(rows.length).toBeGreaterThanOrEqual(1)
    expect(rows.length).toBeLessThan(7)
    expect(screen.getByText("決定の記録 6件")).toBeTruthy()
  })

  it("縮めた図には出ない", () => {
    for (const form of ["mini", "report"] as const) {
      const { container } = draw(form, "change")
      expect(container.querySelector("[data-layer-rows]")).toBeNull()
      cleanup()
    }
  })
})

describe("ArchitectureMapDiagram の兆候のエッジ", () => {
  const SIGNED: MapView = {
    ...VIEW,
    boxes: [
      {
        ...box("a", "画面"),
        place: { column: 0, row: 0 },
        couplings: [
          { box: "c", coChanges: 5 },
          { box: "ghost", coChanges: 2 },
        ],
      },
      { ...box("b", "手続き"), place: { column: 1, row: 0 } },
      { ...box("c", "部品"), place: { column: 2, row: 0 } },
    ],
    edges: [
      { from: "a", to: "b", count: 3, undeclared: false },
      { from: "b", to: "c", count: 5, undeclared: true },
    ],
    intendedEdges: [],
    measures: { complete: true, signCountByKind: {} },
    cycleEdges: [
      { from: "a", to: "b", count: 1 },
      { from: "b", to: "a", count: 1 },
    ],
  }
  const draw = (
    layer: "structure" | "reason" | "change" | "sign",
    form: "full" | "mini" = "full",
    selectedId?: string,
  ) =>
    render(
      <ArchitectureMapDiagram
        view={SIGNED}
        form={form}
        layer={layer}
        {...(selectedId === undefined ? {} : { selectedId })}
        onSelect={() => undefined}
      />,
    )
  const tones = (container: HTMLElement, kind: string) =>
    [...container.querySelectorAll(`[data-edge='${kind}']`)].map((edge) =>
      edge.getAttribute("data-edge-tone"),
    )

  it("輪のエッジを濃い線で足し、実際のエッジは薄く、ずれたエッジは濃い", () => {
    const { container } = draw("sign")

    expect(tones(container, "cycle")).toEqual(["strong", "strong"])
    expect(tones(container, "actual")).toEqual(["faint"])
    expect(tones(container, "undeclared")).toEqual(["strong"])
  })

  it("選んだ箱の隠れた結合の相手へ線と字を足し、図に無い相手は足さない。選ばなければ出ない", () => {
    const selected = draw("sign", "full", "a")

    expect(tones(selected.container, "coupling")).toEqual(["strong"])
    expect(screen.getByText("一緒に 5回")).toBeTruthy()
    cleanup()

    const none = draw("sign")
    expect(none.container.querySelector("[data-edge='coupling']")).toBeNull()
  })

  it("兆候のレイヤー以外と縮めた図では、輪も結合も出ない", () => {
    for (const [layer, form] of [
      ["structure", "full"],
      ["reason", "full"],
      ["change", "full"],
      ["sign", "mini"],
    ] as const) {
      const { container } = draw(layer, form, "a")
      expect(container.querySelector("[data-edge='cycle']")).toBeNull()
      expect(container.querySelector("[data-edge='coupling']")).toBeNull()
      cleanup()
    }
  })
})

describe("ArchitectureMapDiagram のエッジの濃淡", () => {
  const TONED: MapView = {
    ...VIEW,
    boxes: [
      { ...box("a", "画面"), place: { column: 0, row: 0 } },
      { ...box("b", "手続き"), place: { column: 1, row: 0 } },
      { ...box("c", "部品"), place: { column: 2, row: 0 } },
      { ...box("d", "道具"), place: { column: 3, row: 0 } },
    ],
    edges: [
      { from: "a", to: "b", count: 3, undeclared: false },
      { from: "c", to: "d", count: 5, undeclared: false },
      { from: "b", to: "d", count: 9, undeclared: true },
    ],
    intendedEdges: [{ from: "a", to: "c", label: "頼む" }],
  }

  const tones = (container: HTMLElement) =>
    [...container.querySelectorAll("[data-edge]")].map(
      (edge) =>
        `${edge.getAttribute("data-edge") ?? ""}:${edge.getAttribute("data-edge-tone") ?? ""}`,
    )
  const draw = (form: "full" | "mini" | "report", selectedId?: string) =>
    render(
      <ArchitectureMapDiagram
        view={TONED}
        form={form}
        {...(selectedId === undefined ? {} : { selectedId })}
        onSelect={() => undefined}
      />,
    )

  it("何も指さないとき、ずれたエッジのほかは薄く、本数とラベルの字を出さない", () => {
    const { container } = draw("full")

    expect(tones(container).toSorted()).toEqual([
      "actual:faint",
      "actual:faint",
      "intended:faint",
      "undeclared:strong",
    ])
    expect(screen.queryByText("3")).toBeNull()
    expect(screen.queryByText("頼む")).toBeNull()
    expect(screen.getByText("9")).toBeTruthy()
  })

  it("ホバーした箱が端のエッジだけ濃く字つきで、離れると戻る", () => {
    const { container } = draw("full")
    const a = screen.getByRole("button", { name: "画面" })

    fireEvent.pointerEnter(a)
    expect(screen.getByText("3")).toBeTruthy()
    expect(screen.getByText("頼む")).toBeTruthy()
    expect(screen.queryByText("5")).toBeNull()
    expect(tones(container).filter((tone) => tone.endsWith("strong"))).toHaveLength(3)

    fireEvent.pointerLeave(a)
    expect(screen.queryByText("3")).toBeNull()
  })

  it("フォーカスした箱が端のエッジを濃くし、外れると戻る", () => {
    draw("full")
    const c = screen.getByRole("button", { name: "部品" })

    fireEvent.focus(c)
    expect(screen.getByText("5")).toBeTruthy()
    expect(screen.queryByText("3")).toBeNull()

    fireEvent.blur(c)
    expect(screen.queryByText("5")).toBeNull()
  })

  it("選んだ箱が端のエッジを濃くし、ホバーは選んだより優先する", () => {
    draw("full", "a")
    expect(screen.getByText("3")).toBeTruthy()

    fireEvent.pointerEnter(screen.getByRole("button", { name: "部品" }))
    expect(screen.getByText("5")).toBeTruthy()
    expect(screen.queryByText("3")).toBeNull()
  })

  describe("レイヤーごと", () => {
    const LAYERED: MapView = {
      ...TONED,
      intendedEdges: [
        { from: "a", to: "c", label: "頼む", reason: "頼む理由" },
        { from: "c", to: "d" },
        { from: "a", to: "d", label: "字だけ" },
      ],
    }
    const drawLayer = (layer: "structure" | "reason" | "change", selectedId?: string) =>
      render(
        <ArchitectureMapDiagram
          view={LAYERED}
          form="full"
          layer={layer}
          {...(selectedId === undefined ? {} : { selectedId })}
          onSelect={() => undefined}
        />,
      )
    const intendedTones = (container: HTMLElement) =>
      [...container.querySelectorAll("[data-edge='intended']")].map((edge) =>
        edge.getAttribute("data-edge-tone"),
      )
    const actualTones = (container: HTMLElement) =>
      [...container.querySelectorAll("[data-edge='actual']")].map((edge) =>
        edge.getAttribute("data-edge-tone"),
      )

    it("理由は、理由のある意図したエッジと指した箱の意図したエッジだけ濃く、実際のエッジは指しても薄い", () => {
      const idle = drawLayer("reason")
      expect(intendedTones(idle.container)).toEqual(["faint", "faint", "strong"])
      expect(actualTones(idle.container)).toEqual(["faint", "faint"])
      cleanup()

      const pointed = drawLayer("reason", "d")
      expect(intendedTones(pointed.container)).toEqual(["strong", "strong", "strong"])
      expect(actualTones(pointed.container)).toEqual(["faint", "faint"])
    })

    it("理由の字はモジュールより後ろ（手前）に描かれ、線の組には入らない", () => {
      const { container } = drawLayer("reason")

      const label = screen.getByText("頼む")
      expect(label.closest("[data-edge]")).toBeNull()
      const lastBox = [...container.querySelectorAll("[data-box]")].at(-1)
      expect(lastBox?.compareDocumentPosition(label)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    })

    it("変化は、指しても全部の線が薄い", () => {
      const { container } = drawLayer("change", "a")

      expect(intendedTones(container)).toEqual(["faint", "faint", "faint"])
      expect(actualTones(container)).toEqual(["faint", "faint"])
    })

    it("ずれたエッジはどのレイヤーでも濃い", () => {
      for (const layer of ["structure", "reason", "change"] as const) {
        const { container } = drawLayer(layer)
        expect(
          container.querySelector("[data-edge='undeclared']")?.getAttribute("data-edge-tone"),
        ).toBe("strong")
        cleanup()
      }
    })
  })

  it("縮めた図は全部濃いまま", () => {
    for (const form of ["mini", "report"] as const) {
      const { container } = draw(form)
      expect(tones(container).every((tone) => tone.endsWith("strong"))).toBe(true)
      cleanup()
    }
  })
})

function box(id: string, title: string): MapViewBox {
  return mapViewBox(id, { title })
}
