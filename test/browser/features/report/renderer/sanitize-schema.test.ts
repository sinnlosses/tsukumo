import type { Element, Root } from "hast"
import rehypeSanitize from "rehype-sanitize"
import { unified } from "unified"
import { describe, expect, it } from "vitest"

import { REPORT_SANITIZE_SCHEMA } from "../../../../../src/browser/features/report/renderer/sanitize-schema.ts"
import { rehypeStyleAllowlist } from "../../../../../src/browser/features/report/renderer/style-allowlist.ts"

// jsdom は不正な CSS を CSSOM に入れるフェーズで捨てるため、DOM を見ると素通しでも落ちて見える。木の段階で見る。
function sanitizedStyle(style: string): unknown {
  const div: Element = { type: "element", tagName: "div", properties: { style }, children: [] }
  const tree: Root = { type: "root", children: [div] }
  const result = unified()
    .use(rehypeStyleAllowlist)
    .use(rehypeSanitize, REPORT_SANITIZE_SCHEMA)
    .runSync(tree)
  const first = result.children[0]
  return first?.type === "element" ? first.properties["style"] : undefined
}

function sanitizedImageProperties(properties: Element["properties"]): Element["properties"] {
  const img: Element = { type: "element", tagName: "img", properties, children: [] }
  const result = unified()
    .use(rehypeSanitize, REPORT_SANITIZE_SCHEMA)
    .runSync({ type: "root", children: [img] })
  const first = result.children[0]
  return first?.type === "element" ? first.properties : {}
}

describe("REPORT_SANITIZE_SCHEMA の img の dataChangeRegion", () => {
  it("枠の形の値は通り、形の外の値は属性ごと落ちる", () => {
    expect(
      sanitizedImageProperties({ dataChangeRegion: "29.6,44.6,40.5,10.6" })["dataChangeRegion"],
    ).toBe("29.6,44.6,40.5,10.6")
    expect(
      sanitizedImageProperties({ dataChangeRegion: "1,2,3,x" })["dataChangeRegion"],
    ).toBeUndefined()
  })

  it("img 以外には通さない", () => {
    const div: Element = {
      type: "element",
      tagName: "div",
      properties: { dataChangeRegion: "1,2,3,4" },
      children: [],
    }
    const result = unified()
      .use(rehypeSanitize, REPORT_SANITIZE_SCHEMA)
      .runSync({ type: "root", children: [div] })
    const first = result.children[0]

    expect(first?.type === "element" ? first.properties["dataChangeRegion"] : "x").toBeUndefined()
  })
})

describe("REPORT_SANITIZE_SCHEMA の style", () => {
  it("CSS エスケープで書いた url( の抜け道は属性ごと落ちる", () => {
    expect(sanitizedStyle("background:\\75rl(https://example.invalid/x.png)")).toBeUndefined()
  })

  it("モデルが書きうる見た目の style は落ち、tsukumo の棒の幅は残る", () => {
    expect(sanitizedStyle("background-color:red")).toBeUndefined()
    expect(sanitizedStyle("display:grid")).toBeUndefined()
    expect(sanitizedStyle("width: 89%")).toBe("width: 89%")
  })
})

function sanitizedTree(tagName: string, properties: Element["properties"]): Element | undefined {
  const element: Element = { type: "element", tagName, properties, children: [] }
  const result = unified()
    .use(rehypeSanitize, REPORT_SANITIZE_SCHEMA)
    .runSync({ type: "root", children: [element] })
  const first = result.children[0]
  return first?.type === "element" ? first : undefined
}

describe("REPORT_SANITIZE_SCHEMA の class", () => {
  it("記法の名前と言語の class は残り、画面の部品の class は1語ずつ落ちる", () => {
    const div = sanitizedTree("div", {
      className: [
        "note",
        "_diary-notice-frame_ab12c",
        "nav-drawer",
        "astryx-dialog",
        "language-ts",
      ],
    })

    expect(div?.properties["className"]).toEqual(["note", "language-ts"])
  })
})

describe("REPORT_SANITIZE_SCHEMA の SVG", () => {
  it("tsukumo が組む図形と座標の属性は残る", () => {
    const rect = sanitizedTree("rect", { x: "1", y: "2", width: "3", height: "4", rx: "2" })

    expect(rect?.properties).toEqual({ x: "1", y: "2", width: "3", height: "4", rx: "2" })
  })

  it("色・変形の属性と、グループ・tspan・ellipse の要素は落ちる", () => {
    const rect = sanitizedTree("rect", { fill: "red", stroke: "blue", transform: "rotate(5)" })

    expect(rect?.properties).toEqual({})
    expect(sanitizedTree("g", {})).toBeUndefined()
    expect(sanitizedTree("tspan", {})).toBeUndefined()
    expect(sanitizedTree("ellipse", {})).toBeUndefined()
  })
})
