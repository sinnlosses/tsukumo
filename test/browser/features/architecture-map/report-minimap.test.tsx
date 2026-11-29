import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { ReportMinimap } from "../../../../src/browser/features/architecture-map/report-minimap.tsx"
import type { MapViewBox } from "../../../../src/shared/architecture-map/map-view.ts"
import type { ReportMap } from "../../../../src/shared/report/report-map.ts"

afterEach(() => {
  cleanup()
})

function box(id: string, title: string, lane: string, external = false): MapViewBox {
  return { id, title, level: 1, external, hasChildren: false, paths: [], problems: [], lane }
}

const MAP: ReportMap = {
  view: {
    level: 1,
    lanes: [
      { id: "browser", title: "ブラウザ", kind: "runtime" },
      { id: "server", title: "サーバ", kind: "runtime" },
      { id: "external", title: "外部", kind: "external" },
      { id: "shared", title: "共有層", kind: "crosscut" },
    ],
    boxes: [
      box("outside", "外の相手", "external", true),
      box("server", "サーバ", "server"),
      box("browser", "ブラウザ", "browser"),
      box("shared", "共有層", "shared"),
    ],
    edges: [],
    intendedEdges: [],
    closedCount: 0,
    findings: [],
  },
  files: [
    { path: "src/browser/a.tsx", boxes: ["browser"] },
    { path: "src/shared/b.ts", boxes: ["shared", "shared/report"] },
  ],
  middles: [{ id: "shared/report", title: "レポート" }],
  drift: [],
}

describe("ReportMinimap", () => {
  it("区画のある地図では区画の箱に変えた件数と色が付き、外部の中の箱は件数を持たない", () => {
    const { container } = render(
      <ReportMinimap
        map={MAP}
        changed={[
          { path: "src/browser/a.tsx", change: "added" },
          { path: "src/shared/b.ts", change: "modified" },
        ]}
        onSelect={() => undefined}
      />,
    )

    expect(container.querySelector("[data-lane='external']")).toBeTruthy()
    const browser = container.querySelector("[data-box='browser']")
    expect(browser?.getAttribute("data-lane-box")).toBe("true")
    expect(browser?.getAttribute("data-change")).toBe("added")
    expect(browser?.textContent).toContain("+1")
    expect(container.querySelector("[data-box='shared']")?.getAttribute("data-change")).toBe(
      "modified",
    )
    expect(container.querySelector("[data-box='server']")?.getAttribute("data-change")).toBe("none")
    expect(container.querySelector("[data-box='outside']")?.getAttribute("data-change")).toBe(
      "none",
    )
  })

  it("区画の箱を押すと、その大の箱の ID で絞り込む", () => {
    const onSelect = vi.fn<(boxId: string) => void>()
    render(<ReportMinimap map={MAP} changed={[]} onSelect={onSelect} />)

    fireEvent.click(screen.getByRole("button", { name: "共有層" }))

    expect(onSelect).toHaveBeenCalledWith("shared")
  })
})

describe("ReportMinimap の中の箱の札", () => {
  const MIDDLE_MAP: ReportMap = {
    ...MAP,
    files: [
      ...["a1", "a2", "a3", "a4"].map((name) => ({
        path: `src/browser/${name}.ts`,
        boxes: ["browser", "browser/a"],
      })),
      ...["b1", "b2", "b3"].map((name) => ({
        path: `src/browser/${name}.ts`,
        boxes: ["browser", "browser/b"],
      })),
      ...["c1", "c2"].map((name) => ({
        path: `src/browser/${name}.ts`,
        boxes: ["browser", "browser/c"],
      })),
      { path: "src/browser/d1.ts", boxes: ["browser", "browser/d"] },
      { path: "src/browser/e1.ts", boxes: ["browser", "browser/e"] },
    ],
    middles: ["a", "b", "c", "d", "e", "unchanged"].map((id) => ({
      id: `browser/${id}`,
      title: `名前${id}`,
    })),
  }
  const CHANGED = MIDDLE_MAP.files.map((file) => ({ path: file.path, change: "modified" as const }))

  it("札は件数の多い順に3つまで出て、超えた分は押せない「ほか n つ」の字になる", () => {
    const { container } = render(
      <ReportMinimap map={MIDDLE_MAP} changed={CHANGED} onSelect={() => undefined} />,
    )

    const tags = [...container.querySelectorAll("[data-middle-tag]")]
    expect(tags.map((tag) => tag.getAttribute("data-middle-tag"))).toEqual([
      "browser/a",
      "browser/b",
      "browser/c",
    ])
    expect(tags[0]?.textContent).toBe("名前a 4")
    const rest = container.querySelector("[data-middle-rest]")
    expect(rest?.textContent).toBe("ほか 2 つ")
    expect(rest?.closest("[role='button']")).toBeNull()
  })

  it("札を押すと、中の箱の ID で onSelect が呼ばれる", () => {
    const onSelect = vi.fn<(boxId: string) => void>()
    render(<ReportMinimap map={MIDDLE_MAP} changed={CHANGED} onSelect={onSelect} />)

    fireEvent.click(screen.getByRole("button", { name: "名前b" }))

    expect(onSelect).toHaveBeenCalledWith("browser/b")
  })

  it("変えていない中の箱は出ない", () => {
    render(<ReportMinimap map={MIDDLE_MAP} changed={CHANGED} onSelect={() => undefined} />)

    expect(screen.queryByRole("button", { name: "名前unchanged" })).toBeNull()
  })

  it("入力欄へ渡す押下口は無い", () => {
    render(<ReportMinimap map={MIDDLE_MAP} changed={CHANGED} onSelect={() => undefined} />)

    expect(screen.queryByRole("button", { name: /入力欄/ })).toBeNull()
  })

  it("選んだ札は data-selected が true になり、ほかの札は false", () => {
    const { container } = render(
      <ReportMinimap
        map={MIDDLE_MAP}
        changed={CHANGED}
        selectedId="browser/b"
        onSelect={() => undefined}
      />,
    )

    expect(
      container.querySelector("[data-middle-tag='browser/b']")?.getAttribute("data-selected"),
    ).toBe("true")
    expect(
      container.querySelector("[data-middle-tag='browser/a']")?.getAttribute("data-selected"),
    ).toBe("false")
  })

  it("変えた大の箱が札の分だけ縦に伸びる", () => {
    const plain = render(
      <ReportMinimap map={MAP} changed={CHANGED} onSelect={() => undefined} />,
    ).container
    const heightOf = (root: HTMLElement) =>
      Number(
        root.querySelector("[data-box='browser'] rect:not([width='0'])")?.getAttribute("height"),
      )
    const stretched = render(
      <ReportMinimap map={MIDDLE_MAP} changed={CHANGED} onSelect={() => undefined} />,
    ).container

    expect(heightOf(stretched)).toBeGreaterThan(heightOf(plain))
  })
})
