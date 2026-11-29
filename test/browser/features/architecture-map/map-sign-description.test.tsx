import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import {
  BoxSign,
  RepositorySign,
} from "../../../../src/browser/features/architecture-map/map-sign-description.tsx"
import type { MapSign } from "../../../../src/shared/architecture-map/architecture-map.ts"
import type { MapView, MapViewBox } from "../../../../src/shared/architecture-map/map-view.ts"

afterEach(cleanup)

const ALPHA: MapViewBox = {
  id: "a",
  title: "アルファ",
  level: 2,
  external: false,
  hasChildren: false,
  paths: [],
  problems: [],
}

const SIGNS: readonly MapSign[] = [
  {
    kind: "cycle",
    boxes: ["a", "b"],
    remedies: ["split-boundary", "invert-dependency"],
    edges: [{ from: "a", to: "b", count: 1 }],
    commits: 7,
  },
  { kind: "hidden-coupling", boxes: ["a", "c"], remedies: ["declare-contract"], coChanges: 5 },
  {
    kind: "unstable-base",
    boxes: ["a"],
    remedies: ["separate-stable-part"],
    dependents: 4,
    commits: 9,
  },
  { kind: "reason-gap", boxes: ["a"], remedies: ["link-adr"], commits: 3 },
  { kind: "unknown", name: "架空の種類", boxes: ["a"], remedies: ["架空の対処"] },
]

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

describe("BoxSign", () => {
  it("中のモジュールは、種類ごとに名前・件数・根拠・対処を運ばれた順のまま出す", () => {
    const box = {
      ...ALPHA,
      signCount: { total: 5, byKind: { cycle: 1 } },
      signs: SIGNS,
    }
    const { container } = render(<BoxSign box={box} view={viewOf([box])} />)
    const text = container.textContent

    expect(text).toContain("兆候 5件")
    expect(text).toContain("循環依存 1件")
    expect(text).toContain("a・b　7 commits")
    expect(text).toContain("境界の分割・依存の逆転")
    expect(text).toContain("c　一緒に 5回")
    expect(text).toContain("依存される 4件　9 commits")
    expect(text).toContain("3 commits")
    expect(text).toContain("決定の記録へのリンクの追加")
    expect(text.indexOf("循環依存")).toBeLessThan(text.indexOf("隠れた結合"))
  })

  it("知らない種類と対処は字のまま出す", () => {
    const box = {
      ...ALPHA,
      signCount: { total: 1, byKind: { 架空の種類: 1 } },
      signs: SIGNS.slice(4),
    }
    const { container } = render(<BoxSign box={box} view={viewOf([box])} />)

    expect(container.textContent).toContain("架空の種類 1件")
    expect(container.textContent).toContain("架空の対処")
  })

  it("大のモジュールは種類ごとの件数と、中を選ぶ案内だけを出す", () => {
    const box = {
      ...ALPHA,
      level: 1 as const,
      signCount: { total: 3, byKind: { cycle: 2, "reason-gap": 1 } },
    }
    const { container } = render(<BoxSign box={box} view={viewOf([box])} />)

    expect(container.textContent).toContain("循環依存2件")
    expect(container.textContent).toContain("中のモジュールを選ぶと、根拠と対処が出る")
    expect(container.textContent).not.toContain("対処境界")
  })

  it("兆候の無いモジュール", () => {
    const box = { ...ALPHA, signCount: { total: 0, byKind: {} } }
    const { container } = render(<BoxSign box={box} view={viewOf([box])} />)

    expect(container.textContent).toContain("このモジュールに兆候は無い")
  })

  it("履歴が浅いと、浅い履歴で数えたと添える", () => {
    const box = {
      ...ALPHA,
      signCount: { total: 1, byKind: { cycle: 1 } },
      signs: SIGNS.slice(0, 1),
    }
    const { container } = render(<BoxSign box={box} view={viewOf([box], false)} />)

    expect(container.textContent).toContain("浅い履歴で数えた件数")
  })
})

describe("RepositorySign", () => {
  it("図のビューが運ぶ全体の種類ごとの件数を、そのまま出す", () => {
    const boxes: readonly MapViewBox[] = [
      { ...ALPHA, level: 1 as const, signCount: { total: 1, byKind: { cycle: 1 } } },
      {
        ...ALPHA,
        id: "b",
        level: 1 as const,
        signCount: { total: 2, byKind: { cycle: 1, "reason-gap": 1 } },
      },
    ]
    const overview = viewOf(boxes, true, { cycle: 1, "reason-gap": 1 })
    const { container } = render(<RepositorySign overview={overview} />)

    expect(container.textContent).toContain("循環依存1件")
    expect(container.textContent).toContain("理由の網羅1件")
    expect(container.textContent).not.toMatch(/兆候 \d+件/)
  })

  it("兆候が0件の地図は0件と分かる1行を出す", () => {
    const box = { ...ALPHA, level: 1 as const, signCount: { total: 0, byKind: {} } }
    const { container } = render(<RepositorySign overview={viewOf([box])} />)

    expect(container.textContent).toContain("兆候は 0件")
  })
})
