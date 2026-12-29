import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { MermaidBlock as MermaidBlockComponent } from "../../../../../src/browser/features/report/renderer/mermaid-block.tsx"
import type * as MermaidTheme from "../../../../../src/browser/features/report/renderer/mermaid-theme.ts"
import { stubIntersectionObserver } from "../../../../fixture/intersection.ts"
import { typedElement } from "../../../../typed-element.ts"

// jsdom には canvas が無く、色のトークンも解けない。
// --ink は地に重ねると色の替わる透けたトークンとして、解き方ごとに別の hex を返す。
vi.mock("../../../../../src/browser/features/report/renderer/theme-color.ts", () => ({
  resolveColor: () => "rgb(0, 0, 0)",
  resolveHex: (_node: unknown, property: string) => (property === "--ink" ? "#112233" : "#000000"),
  resolveHexOver: (_node: unknown, property: string) =>
    property === "--surface-raised" ? "#aabbcc" : property === "--ink" ? "#445566" : "#000000",
}))

const FRAME = "pre.mermaid-figure"

const scripts: Node[] = []

const initialize = vi.fn<(config: unknown) => void>()
const renderDiagram = vi.fn<(id: string, code: string) => Promise<{ svg: string }>>()

let MermaidBlock: typeof MermaidBlockComponent

beforeEach(async () => {
  stubIntersectionObserver(true)
  vi.resetModules()
  ;({ MermaidBlock } =
    await import("../../../../../src/browser/features/report/renderer/mermaid-block.tsx"))
  scripts.length = 0
  initialize.mockClear()
  renderDiagram.mockReset()
  renderDiagram.mockImplementation((id: string, code: string) =>
    Promise.resolve({
      svg: `<svg id="${id}"><g marker-end="url(#${id}_arrow)"></g><text>${code}</text></svg>`,
    }),
  )
  vi.stubGlobal("mermaid", { initialize, render: renderDiagram })
  // jsdom は <script> を読まないので、足された script の読み込み完了はテストが送る。
  vi.spyOn(document.head, "appendChild").mockImplementation((node) => {
    if (node.nodeName === "SCRIPT") {
      scripts.push(node)
    }
    return node
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// 図を描く順番待ちが1つ進んでから `<script>` が足されるので、足されるのを待ってから読み込み完了を送る。
async function finishLoading(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
  })
  for (const script of scripts) {
    script.dispatchEvent(new Event("load"))
  }
}

describe("MermaidBlock の描いた SVG の使い回し", () => {
  it("同じソースを開き直しても、描き直さず初期化もやり直さない", async () => {
    const first = render(<MermaidBlock code="graph A1" />)
    await finishLoading()
    await waitFor(() => {
      expect(first.container.querySelector("svg")).not.toBeNull()
    })
    first.unmount()
    const second = render(<MermaidBlock code="graph A1" />)

    expect(second.container.querySelector(`${FRAME} svg`)).not.toBeNull()
    expect(second.container.querySelector("pre")?.getAttribute("data-processed")).toBe("true")
    expect(renderDiagram).toHaveBeenCalledTimes(1)
    expect(initialize).toHaveBeenCalledTimes(1)
  })

  it("同じ図が2つ並んでも、描くのは1回で SVG の中の id の参照は自分の id を指す", async () => {
    const view = render(
      <>
        <MermaidBlock code="graph B1" />
        <MermaidBlock code="graph B1" />
      </>,
    )
    await finishLoading()
    await waitFor(() => {
      expect(view.container.querySelectorAll("svg")).toHaveLength(2)
    })

    expect(renderDiagram).toHaveBeenCalledTimes(1)
    const svgs = [...view.container.querySelectorAll("svg")]
    const ids = svgs.map((svg) => svg.id)
    expect(new Set(ids).size).toBe(2)
    for (const svg of svgs) {
      expect(svg.querySelector("g")?.getAttribute("marker-end")).toBe(`url(#${svg.id}_arrow)`)
      for (const other of ids.filter((id) => id !== svg.id)) {
        expect(svg.outerHTML).not.toContain(other)
      }
    }
  })

  it("描いた図も覚えた図も、ノードの塗りをトークンの参照で書いて差す", async () => {
    renderDiagram.mockImplementation((id: string) =>
      Promise.resolve({ svg: `<svg id="${id}"><rect fill="#aabbcc"></rect></svg>` }),
    )
    const first = render(<MermaidBlock code="graph T1" />)
    await finishLoading()
    await waitFor(() => {
      expect(first.container.querySelector("rect")).not.toBeNull()
    })
    first.unmount()
    const again = render(<MermaidBlock code="graph T1" />)
    await waitFor(() => {
      expect(again.container.querySelector("rect")).not.toBeNull()
    })

    expect(renderDiagram).toHaveBeenCalledTimes(1)
    expect(again.container.querySelector("rect")?.getAttribute("fill")).toBe(
      "var(--surface-raised, #aabbcc)",
    )
  })

  it("sequenceDiagram の矢印の番号は、ソースでなく初期化の設定で振る", async () => {
    render(<MermaidBlock code="sequenceDiagram N1" />)
    await finishLoading()
    await waitFor(() => {
      expect(renderDiagram).toHaveBeenCalledTimes(1)
    })

    expect(initialize.mock.calls[0]?.[0]).toMatchObject({
      sequence: { showSequenceNumbers: true },
    })
    expect(renderDiagram.mock.calls[0]?.[1]).toBe("sequenceDiagram N1")
  })

  it("sequenceDiagram の長い字は、登場者の間隔に合わせて折り返す設定で描く", async () => {
    render(<MermaidBlock code="sequenceDiagram W1" />)
    await finishLoading()
    await waitFor(() => {
      expect(renderDiagram).toHaveBeenCalledTimes(1)
    })

    expect(initialize.mock.calls[0]?.[0]).toMatchObject({ sequence: { wrap: true } })
  })

  it("違うソースは別々に描くが、初期化は1回のまま", async () => {
    const view = render(
      <>
        <MermaidBlock code="graph C1" />
        <MermaidBlock code="graph C2" />
      </>,
    )
    await finishLoading()
    await waitFor(() => {
      expect(view.container.querySelectorAll("svg")).toHaveLength(2)
    })

    expect(renderDiagram).toHaveBeenCalledTimes(2)
    expect(initialize.mock.calls.length).toBeLessThanOrEqual(1)
  })

  it("描けなかったソースは覚えず、次のマウントでもう一度描く", async () => {
    renderDiagram.mockRejectedValueOnce(new Error("構文エラー"))
    const first = render(<MermaidBlock code="graph D1" />)
    await finishLoading()
    await waitFor(() => {
      expect(first.container.querySelector(".mermaid-broken")).not.toBeNull()
    })
    expect(first.container.querySelector("pre code")?.textContent).toBe("graph D1")
    first.unmount()

    const second = render(<MermaidBlock code="graph D1" />)
    await waitFor(() => {
      expect(second.container.querySelector("svg")).not.toBeNull()
    })

    expect(renderDiagram).toHaveBeenCalledTimes(2)
  })
})

describe("MermaidBlock の描いた SVG の外部の参照", () => {
  const EXTERNAL = "https://example.invalid"

  // happy-dom は svg の中の style の文を読み落とすので、style は svg の前に置く
  function svgWithExternalReferences(id: string): string {
    return [
      `<style>@import url("${EXTERNAL}/a.css"); #${id} .node { fill: red; filter: url(#${id}-shadow); } #${id} .bg { background: url(${EXTERNAL}/b.png); }</style>`,
      `<svg id="${id}">`,
      `<g marker-end="url(#${id}_arrow)" style="filter: url(#${id}-shadow); background-image: url('${EXTERNAL}/c.png'); fill: red">`,
      `<image href="${EXTERNAL}/d.png"></image>`,
      `<image xlink:href="${EXTERNAL}/e.png"></image>`,
      `<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">`,
      `<img src="${EXTERNAL}/f.png" srcset="${EXTERNAL}/g.png 2x">`,
      `<video poster="${EXTERNAL}/h.png"></video>`,
      `<input type="image" src="${EXTERNAL}/i.png">`,
      `<form action="${EXTERNAL}/j"><button formaction="${EXTERNAL}/k">x</button></form>`,
      `</div></foreignObject>`,
      `</g></svg>`,
    ].join("")
  }

  function expectNoExternalReference(pre: Element | null): void {
    const svg = pre?.querySelector("svg")
    if (pre === null || svg === null || svg === undefined) {
      throw new Error("描いた SVG が無い")
    }
    expect(pre.innerHTML).not.toContain(EXTERNAL)
    expect(pre.innerHTML).not.toMatch(/@import/i)
    expect(svg.querySelector("g")?.getAttribute("marker-end")).toBe(`url(#${svg.id}_arrow)`)
    expect(svg.querySelector("g")?.getAttribute("style")).toContain(`url(#${svg.id}-shadow)`)
    expect(pre.querySelector("style")?.textContent).toContain(`url(#${svg.id}-shadow)`)
  }

  it("初回の描画にも控えからの再描画にも、断片のほかを指す参照を残さない", async () => {
    renderDiagram.mockImplementation((id: string) =>
      Promise.resolve({ svg: svgWithExternalReferences(id) }),
    )
    const first = render(<MermaidBlock code="graph X1" />)
    await finishLoading()
    await waitFor(() => {
      expect(first.container.querySelector("pre svg")).not.toBeNull()
    })
    expectNoExternalReference(first.container.querySelector(FRAME))
    first.unmount()

    const second = render(<MermaidBlock code="graph X1" />)
    expect(renderDiagram).toHaveBeenCalledTimes(1)
    expectNoExternalReference(second.container.querySelector(FRAME))
  })
})

describe("MermaidBlock の図の中のリンク", () => {
  const LINKED = "https://linked.example.invalid"

  function svgWithLinks(id: string): string {
    return [
      `<svg id="${id}">`,
      `<a href="${LINKED}/node"><text>架空のノード</text></a>`,
      `<a href="javascript:alert(1)"><text>架空の危険</text></a>`,
      `<a href="relative/page"><text>架空の相対</text></a>`,
      `</svg>`,
    ].join("")
  }

  async function drawnWithLinks(code: string): Promise<HTMLElement> {
    renderDiagram.mockImplementation((id: string) => Promise.resolve({ svg: svgWithLinks(id) }))
    const view = render(<MermaidBlock code={code} />)
    await finishLoading()
    await waitFor(() => {
      expect(view.container.querySelector("pre svg")).not.toBeNull()
    })
    return typedElement(view.container.querySelector("pre"), HTMLElement, "図の枠")
  }

  it("許可したスキームのリンクは href を保って新しいタブで開き、javascript: と相対のリンクは href を失う", async () => {
    const pre = await drawnWithLinks("graph L1")

    expect(
      [...pre.querySelectorAll("a")].map((a) => [
        a.textContent,
        a.getAttribute("href"),
        a.getAttribute("target"),
        a.getAttribute("rel"),
      ]),
    ).toEqual([
      ["架空のノード", `${LINKED}/node`, "_blank", "noopener noreferrer"],
      ["架空の危険", null, null, null],
      ["架空の相対", null, null, null],
    ])
  })

  it("図の中のリンクを押しても拡大は開かず、リンクの外を押すと開く", async () => {
    const pre = await drawnWithLinks("graph L2")

    fireEvent.click(typedElement(pre.querySelector("svg > a text"), Element, "ノードのリンクの字"))
    expect(document.querySelector("dialog[aria-label='画像の拡大']")).toBeNull()

    fireEvent.click(pre)
    expect(document.querySelector("dialog[aria-label='画像の拡大']")).not.toBeNull()
  })
})

describe("MermaidBlock の幅の段", () => {
  // jsdom は配置しないので、描いた幅を `<pre>` の段とソース（TD か LR か）から決めて返す。
  function stubDrawnWidth(
    widthOf: (measure: string | undefined, topDown: boolean) => number,
  ): void {
    renderDiagram.mockImplementation((id: string, code: string) =>
      Promise.resolve({
        svg: `<svg id="${id}" viewBox="0 0 1000 400"><text>${code}</text></svg>`,
      }),
    )
    vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: SVGElement,
    ) {
      const width = widthOf(
        this.closest("pre")?.getAttribute("data-measure") ?? undefined,
        (this.textContent ?? "").startsWith("flowchart TD"),
      )
      return new DOMRect(0, 0, width, width * 0.4)
    })
  }

  async function drawn(code: string): Promise<HTMLElement> {
    const view = render(<MermaidBlock code={code} />)
    await finishLoading()
    await waitFor(() => {
      expect(view.container.querySelector(`${FRAME} svg`)).not.toBeNull()
    })
    const pre = view.container.querySelector<HTMLElement>(FRAME)
    if (pre === null) {
      throw new Error(`${FRAME} が無い`)
    }
    return pre
  }

  it.each([
    ["本文の列で 12px 以上なら body のまま", () => 750, "body"],
    [
      "本文の列で足りず 63em で足りるなら wide にする",
      (measure?: string) => (measure === "body" ? 600 : 800),
      "wide",
    ],
  ])("%s（1回だけ描く）", async (_name, widthOf, expected) => {
    stubDrawnWidth(widthOf)
    const pre = await drawn("flowchart LR\n  A1 --> B1")
    expect(pre.dataset["measure"]).toBe(expected)
    expect(renderDiagram).toHaveBeenCalledTimes(1)
  })

  it("LR がどの段でも足りないとき TD で描き直し、TD で足りる段にする", async () => {
    stubDrawnWidth((_, topDown) => (topDown ? 900 : 300))
    const pre = await drawn("flowchart LR\n  A3 --> B3")
    expect(renderDiagram).toHaveBeenCalledTimes(2)
    expect(renderDiagram.mock.calls[1]?.[1]).toBe("flowchart TD\n  A3 --> B3")
    expect(pre.dataset["measure"]).toBe("body")
    expect(pre.hasAttribute("data-figure-shrunk")).toBe(false)
  })

  it("TD でも足りない図は、最も広い段に縮めて置き、縮んだ印を付ける", async () => {
    stubDrawnWidth(() => 300)
    const pre = await drawn("flowchart LR\n  A4 --> B4")
    expect(renderDiagram).toHaveBeenCalledTimes(2)
    expect(pre.dataset["measure"]).toBe("full")
    expect(pre.hasAttribute("data-figure-shrunk")).toBe(true)
  })

  it("LR でない図は描き直さず、足りなければ最も広い段に縮めて置く", async () => {
    stubDrawnWidth(() => 300)
    const pre = await drawn("sequenceDiagram\n  A5->>B5: x")
    expect(renderDiagram).toHaveBeenCalledTimes(1)
    expect(pre.dataset["measure"]).toBe("full")
    expect(pre.hasAttribute("data-figure-shrunk")).toBe(true)
  })

  it("LR を描き終えたところで取り消されても、覚えた LR を次に差すときは TD にする", async () => {
    stubDrawnWidth((_, topDown) => (topDown ? 900 : 300))
    const code = "flowchart LR\n  A8 --> B8"
    let finish: () => void = () => undefined
    renderDiagram.mockImplementationOnce(
      (id: string, source: string) =>
        new Promise((resolve) => {
          finish = () =>
            resolve({
              svg: `<svg id="${id}" viewBox="0 0 1000 400"><text>${source}</text></svg>`,
            })
        }),
    )
    const first = render(<MermaidBlock code={code} />)
    await finishLoading()
    await waitFor(() => {
      expect(renderDiagram).toHaveBeenCalledTimes(1)
    })
    first.unmount()
    await act(async () => {
      finish()
      await Promise.resolve()
    })

    const pre = await drawn(code)
    await waitFor(() => {
      expect(pre.dataset["measure"]).toBe("body")
    })
    expect(renderDiagram.mock.calls.at(-1)?.[1]).toBe("flowchart TD\n  A8 --> B8")
  })

  it("側で覚えた LR を本体で差すときも、足りなければ TD にする", async () => {
    stubDrawnWidth((_, topDown) => (topDown ? 900 : 300))
    const code = "flowchart LR\n  A9 --> B9"
    const side = document.createElement("div")
    side.className = "report-compare-figure-side"
    document.body.append(side)
    const sideView = render(<MermaidBlock code={code} />, { container: side })
    await finishLoading()
    await waitFor(() => {
      expect(sideView.container.querySelector(`${FRAME} svg`)).not.toBeNull()
    })
    sideView.unmount()
    side.remove()
    expect(renderDiagram).toHaveBeenCalledTimes(1)

    const pre = await drawn(code)
    await waitFor(() => {
      expect(pre.dataset["measure"]).toBe("body")
    })
    expect(renderDiagram).toHaveBeenCalledTimes(2)
    expect(renderDiagram.mock.calls[1]?.[1]).toBe("flowchart TD\n  A9 --> B9")
  })

  it("TD も覚えていれば、3 回目は描かずに差す", async () => {
    stubDrawnWidth((_, topDown) => (topDown ? 900 : 300))
    const code = "flowchart LR\n  A10 --> B10"
    const first = await drawn(code)
    await waitFor(() => {
      expect(first.dataset["measure"]).toBe("body")
    })
    cleanup()
    const second = await drawn(code)
    await waitFor(() => {
      expect(second.dataset["measure"]).toBe("body")
    })
    expect(renderDiagram).toHaveBeenCalledTimes(2)
  })

  it("前後の部品の側の図にはフェーズを当てない", async () => {
    stubDrawnWidth(() => 300)
    const side = document.createElement("div")
    side.className = "report-compare-figure-side"
    document.body.append(side)
    const view = render(<MermaidBlock code={"flowchart LR\n  A6 --> B6"} />, { container: side })
    await finishLoading()
    await waitFor(() => {
      expect(view.container.querySelector(`${FRAME} svg`)).not.toBeNull()
    })
    expect(renderDiagram).toHaveBeenCalledTimes(1)
    expect(view.container.querySelector(FRAME)?.hasAttribute("data-measure")).toBe(false)
    side.remove()
  })
})

describe("MermaidBlock の見えてから描く", () => {
  it("見えるまでは描画を始めず、手すきまで読み込みも待ち、ソースの字なしの高さのある枠を出す", async () => {
    const idle: (() => void)[] = []
    vi.stubGlobal("requestIdleCallback", (callback: () => void) => idle.push(callback))
    const intersection = stubIntersectionObserver(false)
    const view = render(<MermaidBlock code={"graph A\nA --> B\nB --> C"} />)
    await finishLoading()

    const pre = view.container.querySelector(FRAME)
    expect(scripts).toHaveLength(0)
    expect(renderDiagram).not.toHaveBeenCalled()
    expect(pre?.getAttribute("data-pending")).toBe("unseen")
    expect(pre?.textContent).toBe("")
    expect(pre instanceof HTMLElement && pre.style.getPropertyValue("--frame-height")).toBe("268px")

    act(() => {
      for (const callback of idle) {
        callback()
      }
    })
    expect(scripts).toHaveLength(1)
    expect(renderDiagram).not.toHaveBeenCalled()

    act(() => {
      intersection.intersect()
    })
    await finishLoading()
    await waitFor(() => {
      expect(view.container.querySelector(`${FRAME} svg`)).not.toBeNull()
    })
    expect(view.container.querySelector(FRAME)?.hasAttribute("data-pending")).toBe(false)
  })
})

describe("MermaidBlock の拡大", () => {
  it("描く前に押しても開かず、描き終えたあとに押すと拡大の面が開く", async () => {
    const view = render(<MermaidBlock code="graph Z1" />)
    const pre = view.container.querySelector(FRAME)
    expect(pre?.getAttribute("role")).toBe("button")

    fireEvent.click(pre ?? view.container)
    expect(document.querySelector("dialog[aria-label='画像の拡大']")).toBeNull()

    await finishLoading()
    await waitFor(() => {
      expect(view.container.querySelector(`${FRAME} svg`)).not.toBeNull()
    })
    fireEvent.click(pre ?? view.container)

    expect(
      document.querySelector("dialog[aria-label='画像の拡大'] img")?.getAttribute("src"),
    ).toContain("data:image/svg+xml")
  })
})

describe("MermaidBlock のソースの色のトークン", () => {
  it("var(--…) を hex に置き換えてから描く", async () => {
    render(<MermaidBlock code={"graph T1\n  classDef a stroke:var(--state-ok),fill:var(--ink)"} />)
    await finishLoading()
    await waitFor(() => {
      expect(renderDiagram).toHaveBeenCalledTimes(1)
    })

    expect(renderDiagram.mock.calls[0]?.[1]).toBe(
      "graph T1\n  classDef a stroke:#000000,fill:#445566",
    )
  })
})

// 差し込む前の書き換えは図を描かずに確かめる（happy-dom は innerHTML で読んだ SVG の <style> の字を落とすので、要素を組んで作る）。
describe("mermaid の図の色をトークンの参照で書く", () => {
  const SVG_NS = "http://www.w3.org/2000/svg"
  let theme: typeof MermaidTheme

  beforeEach(async () => {
    // 図を描かないので <script> を捕まえる差し替えは要らず、固定の <style> を head へ足させる
    vi.mocked(document.head.appendChild).mockRestore()
    for (const pin of document.head.querySelectorAll("style[data-mermaid-token-pin]")) {
      pin.remove()
    }
    theme = await import("../../../../../src/browser/features/report/renderer/mermaid-theme.ts")
  })

  function drawnFigure(): HTMLPreElement {
    const pre = document.createElement("pre")
    const svg = document.createElementNS(SVG_NS, "svg")
    const style = document.createElementNS(SVG_NS, "style")
    style.textContent = ".a { fill: #AABBCC; stroke: #112233; }"
    const rect = document.createElementNS(SVG_NS, "rect")
    rect.setAttribute("fill", "#aabbcc")
    rect.setAttribute("stroke", "#99aa00")
    rect.setAttribute("style", "color:#112233")
    svg.append(style, rect)
    pre.append(svg)
    document.body.append(pre)
    theme.resolveFigureTheme(pre)
    return pre
  }

  const pinText = (): string =>
    document.head.querySelector("style[data-mermaid-token-pin]")?.textContent ?? ""

  it("style の文と色の属性にある、解いたトークンの hex だけを var(--トークン, #hex) で書く", () => {
    const pre = drawnFigure()

    theme.writeTokenColors(pre)

    expect(pre.querySelector("style")?.textContent).toBe(
      ".a { fill: var(--surface-raised, #AABBCC); stroke: var(--ink, #112233); }",
    )
    const rect = pre.querySelector("rect")
    expect(rect?.getAttribute("fill")).toBe("var(--surface-raised, #aabbcc)")
    expect(rect?.getAttribute("stroke")).toBe("#99aa00")
    expect(rect?.getAttribute("style")).toBe("color:var(--ink, #112233)")
  })

  it("画面だけ、図の中のトークンを描いたときの hex に固定する", () => {
    theme.writeTokenColors(drawnFigure())

    expect(pinText()).toMatch(/^@media screen \{ body pre\.mermaid-figure svg \{ .* \} \}$/u)
    expect(pinText()).toContain("--ink: #112233;")
    expect(pinText()).toContain("--surface-raised: #aabbcc;")
  })

  it("1つのトークンが2つ目に解けた hex は var で書かない（固定の hex と違う色になるため）", () => {
    const pre = drawnFigure()
    theme.resolveTokens("classDef a fill:var(--ink)", pre)
    pre.querySelector("rect")?.setAttribute("stroke", "#445566")

    theme.writeTokenColors(pre)

    expect(pre.querySelector("rect")?.getAttribute("stroke")).toBe("#445566")
    expect(pinText()).toContain("--ink: #112233;")
  })

  it("テーマが変わって対応を忘れたら、固定も空にする", () => {
    theme.writeTokenColors(drawnFigure())

    theme.forgetTokens()

    expect(pinText()).toBe("")
  })

  // mermaid 13 の形の箱（rx 無し・状態・丸い端）・エッジラベル・参加者の箱を持つ SVG を2つ並べ、規則ごとに当たった要素の名前を返す
  function sheetHits(): readonly (readonly string[])[] {
    const figure = (id: string): string =>
      `<svg id="${id}"><g class="node"><rect data-id="${id}-box"></rect><rect data-id="${id}-state" rx="5"></rect><rect data-id="${id}-stadium" rx="17.5"></rect></g><g class="edgeLabel"><rect data-id="${id}-label" rx="6"></rect><text data-id="${id}-text"></text></g><rect class="actor" data-id="${id}-actor" rx="3"></rect><circle class="sequenceNumberCircle" data-id="${id}-number"></circle></svg>`
    document.body.innerHTML = figure("figure-1") + figure("figure-2")
    const style = document.createElement("style")
    style.textContent = theme.resolveFigureTheme(document.body).sheet("figure-1")
    document.head.append(style)
    const rules = [...(style.sheet?.cssRules ?? [])].filter((rule) => rule instanceof CSSStyleRule)
    style.remove()
    return rules.map((rule) =>
      [...document.querySelectorAll(rule.selectorText)].map(
        (element) => element.getAttribute("data-id") ?? element.id,
      ),
    )
  }

  it("差す見た目の規則は、どれも渡した id の SVG の中の要素だけに当たる", () => {
    const hits = sheetHits()

    expect(hits.every((elements) => elements.length > 0)).toBe(true)
    expect(hits.flat().filter((element) => !element.startsWith("figure-1"))).toEqual([])
  })

  it("角は rx の無い箱・状態の箱・参加者の箱に当て、丸い端の箱には当てない", () => {
    expect(sheetHits()).toContainEqual(["figure-1-box", "figure-1-state", "figure-1-actor"])
  })
})
