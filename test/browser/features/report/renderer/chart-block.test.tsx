import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react"
import { Activity, createRef } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ChartBlock } from "../../../../../src/browser/features/report/renderer/chart-block.tsx"
import type { ChartTooltipControl } from "../../../../../src/browser/features/report/renderer/chart-tooltip.ts"
import { FenceFigure } from "../../../../../src/browser/features/report/renderer/fence-figure.tsx"
import { FakeResizeObserver } from "../../../../fixture/fake-resize-observer.ts"
import { stubIntersectionObserver } from "../../../../fixture/intersection.ts"
import { stubMediaQuery } from "../../../phone-width.ts"

// jsdom には canvas が無く、色のトークンも解けない。
vi.mock("../../../../../src/browser/features/report/renderer/theme-color.ts", () => ({
  resolveColor: () => "rgb(0, 0, 0)",
  resolveColorMix: () => "rgb(0, 0, 0)",
  resolveHex: () => "#000000",
  resolveHexOver: () => "#000000",
  resolveHexDimmed: () => "#000000",
}))

const SPEC_A = '{"type":"bar","data":{}}'
const SPEC_B = '{"type":"line","data":{}}'

const SPEC_ITEMS =
  '{"type":"bar","data":{"labels":["A","B"],"datasets":[{"label":"x","data":[1,2]},{"label":"y","data":[3,4]}]}}'

type Instance = {
  readonly destroy: ReturnType<typeof vi.fn>
  readonly setActiveElements: ReturnType<typeof vi.fn>
  readonly update: ReturnType<typeof vi.fn>
}

const instances: Instance[] = []
const activeCalls: unknown[] = []
const scripts: Node[] = []

class FakeChart implements Instance {
  static readonly defaults = {
    color: "",
    maintainAspectRatio: true,
    font: { family: "" },
    scale: { grid: { color: "", display: true }, border: { color: "" }, ticks: { color: "" } },
    plugins: { colors: { enabled: true }, legend: { display: true } },
    set: vi.fn<() => void>(),
  }
  static readonly register = vi.fn<() => void>()
  readonly destroy = vi.fn<() => void>()
  readonly data: { labels?: unknown[]; datasets: { label?: string; data: unknown[] }[] }
  readonly tooltip = { setActiveElements: vi.fn<(active: unknown, position: unknown) => void>() }
  readonly setActiveElements = vi.fn<(active: unknown) => void>((active) => {
    activeCalls.push(active)
  })
  readonly update = vi.fn<() => void>()
  readonly resize: () => void = vi.fn<() => void>()

  constructor(_canvas?: unknown, config?: { data?: FakeChart["data"] }) {
    this.data = config?.data ?? { datasets: [] }
    instances.push(this)
  }
}

beforeEach(() => {
  stubIntersectionObserver(true)
  instances.length = 0
  activeCalls.length = 0
  scripts.length = 0
  vi.stubGlobal("Chart", FakeChart)
  // jsdom は <script> を読まないので、足された script の読み込み完了はテストが送る。
  // 読み込みの Promise は最初の1回だけ作られ、以降は解決済みのものが返る。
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

function finishLoading(): void {
  for (const script of scripts) {
    script.dispatchEvent(new Event("load"))
  }
}

describe("ChartBlock の見えてから描く", () => {
  it("見えるまでは読み込みも生成も始めず、見えたら描く", async () => {
    const intersection = stubIntersectionObserver(false)
    render(<ChartBlock spec={SPEC_A} />)
    finishLoading()

    expect(scripts).toHaveLength(0)
    expect(instances).toHaveLength(0)

    act(() => {
      intersection.intersect()
    })
    finishLoading()
    await waitFor(() => {
      expect(instances).toHaveLength(1)
    })
  })

  it("印刷のあいだに描く番が来ても作らず、画面へ戻ってから描く", async () => {
    const print = stubMediaQuery(true)
    render(<ChartBlock spec={SPEC_A} />)
    finishLoading()
    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })

    expect(instances).toHaveLength(0)

    act(() => {
      print.change(false)
    })
    finishLoading()
    await waitFor(() => {
      expect(instances).toHaveLength(1)
    })
  })
})

describe("ChartBlock の入れ物", () => {
  it("spec の tsukumo.height を入れ物の高さにし、Chart.js へ渡す設定からは外す", async () => {
    const created: unknown[] = []
    vi.stubGlobal(
      "Chart",
      class extends FakeChart {
        constructor(canvas: unknown, config: { data?: FakeChart["data"] }) {
          super(canvas, config)
          created.push(config)
        }
      },
    )
    const view = render(<ChartBlock spec='{"type":"bar","tsukumo":{"height":356}}' />)
    finishLoading()
    await waitFor(() => {
      expect(created).toHaveLength(1)
    })

    const block = view.container.querySelector<HTMLElement>(".chart-block")
    expect(block?.style.height).toBe("356px")
    expect(created[0]).toEqual({ type: "bar" })
  })

  it("描くあいだに入れ物の高さが書き換わっても、描き終えた時点で canvas がその高さになっている", async () => {
    vi.stubGlobal(
      "Chart",
      class extends FakeChart {
        private readonly canvas: HTMLCanvasElement

        constructor(canvas: HTMLCanvasElement, config: { data?: FakeChart["data"] }) {
          super(canvas, config)
          this.canvas = canvas
          this.resize()
          canvas.parentElement?.style.setProperty("height", "264px")
        }

        override readonly resize = (): void => {
          this.canvas.style.height = this.canvas.parentElement?.style.height ?? ""
        }
      },
    )
    const view = render(<ChartBlock spec='{"type":"bar","tsukumo":{"height":240}}' />)
    const canvas = view.container.querySelector("canvas")
    expect(canvas?.dataset["processed"]).toBeUndefined()
    finishLoading()
    await waitFor(() => {
      expect(canvas?.dataset["processed"]).toBe("true")
    })

    expect(canvas?.style.height).toBe("264px")
  })

  it.each([
    ["動きを減らす設定", SPEC_A, true],
    [
      "値の字を行き先に置く share",
      '{"type":"bar","options":{"plugins":{"tsukumo-direct-label":{"mode":"share"}}}}',
      false,
    ],
  ])("%sでは、動きを外して渡す", async (_name, spec, reducedMotion) => {
    stubMediaQuery(reducedMotion, { print: false })
    const created: unknown[] = []
    vi.stubGlobal(
      "Chart",
      class extends FakeChart {
        constructor(canvas: unknown, config: { data?: FakeChart["data"] }) {
          super(canvas, config)
          created.push(config)
        }
      },
    )
    render(<ChartBlock spec={spec} />)
    finishLoading()
    await waitFor(() => {
      expect(created).toHaveLength(1)
    })

    expect(created[0]).toHaveProperty("options.animation", false)
  })
})

describe("ChartBlock の棒の向き", () => {
  const NARROW = 300
  const WIDE = 700
  const SPEC_TURNABLE = JSON.stringify({
    type: "bar",
    data: { labels: ["架空の項目"], datasets: [] },
    options: {},
    tsukumo: { height: 280, horizontal: { options: { indexAxis: "y" }, height: 104 } },
  })

  /** 狭い canvas では項目名が斜めになる図。確かめるだけの図（`animation: false`）は控えない。 */
  function stubTurnableChart(): string[] {
    const drawn: string[] = []
    vi.stubGlobal(
      "Chart",
      class extends FakeChart {
        readonly scales: { readonly x: { readonly labelRotation: number } }
        readonly options = { plugins: {} }
        readonly chartArea = { left: 0, right: 0, top: 0, bottom: 0 }
        readonly ctx = { save: vi.fn<() => void>(), restore: vi.fn<() => void>() }

        constructor(
          canvas: HTMLCanvasElement,
          config: {
            data?: FakeChart["data"]
            options: { indexAxis?: string; responsive?: boolean }
          },
        ) {
          super(canvas, config)
          this.scales = { x: { labelRotation: canvas.width < 400 ? 30 : 0 } }
          if (config.options.responsive !== false) {
            drawn.push(config.options.indexAxis === "y" ? "横" : "縦")
          }
        }
      },
    )
    return drawn
  }

  function stubWidth(initial: number): (next: number) => void {
    let width = initial
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => width)
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, 0, width, 0),
    )
    return (next) => {
      width = next
      act(() => {
        for (const observer of FakeResizeObserver.instances) {
          observer.callback()
        }
      })
    }
  }

  beforeEach(() => {
    FakeResizeObserver.instances.length = 0
    vi.stubGlobal("ResizeObserver", FakeResizeObserver)
  })

  async function drawAt(width: number) {
    const drawn = stubTurnableChart()
    const resize = stubWidth(width)
    const view = render(<ChartBlock spec={SPEC_TURNABLE} />)
    finishLoading()
    await waitFor(() => {
      expect(drawn).toHaveLength(1)
    })
    const height = () => view.container.querySelector<HTMLElement>(".chart-block")?.style.height
    return { drawn, resize, height, view }
  }

  it.each([
    ["縦の高さを持つ図", { height: 280 }, "280px"],
    ["高さを持たない図", undefined, ""],
  ])("横棒で描いたあとに中身が%sへ替わると、横棒の高さを残さない", async (_, tsukumo, expected) => {
    const { drawn, height, view } = await drawAt(NARROW)
    expect(height()).toBe("104px")

    view.rerender(
      <ChartBlock
        spec={JSON.stringify({ type: "bar", data: { datasets: [] }, options: {}, tsukumo })}
      />,
    )
    await waitFor(() => {
      expect(drawn).toEqual(["横", "縦"])
    })

    expect(height()).toBe(expected)
  })

  it("縦では項目名が斜めになる幅なら横棒で描き、幅が戻れば縦に描き直して高さも戻す", async () => {
    const { drawn, resize, height } = await drawAt(NARROW)
    expect(drawn).toEqual(["横"])
    expect(height()).toBe("104px")

    resize(WIDE)

    expect(drawn).toEqual(["横", "縦"])
    expect(height()).toBe("280px")
  })

  it("向きが変わらない幅の変化では描き直さない", async () => {
    const { drawn, resize } = await drawAt(WIDE)

    resize(WIDE - 100)

    expect(drawn).toEqual(["縦"])
  })

  it("印刷のあいだに幅が変わっても向きを替えない", async () => {
    const print = stubMediaQuery(false)
    const { drawn, resize } = await drawAt(WIDE)

    print.change(true)
    resize(NARROW)

    expect(drawn).toEqual(["縦"])
  })

  it("閉じた畳みの中（幅が 0）では縦で描く", async () => {
    const { drawn } = await drawAt(0)

    expect(drawn).toEqual(["縦"])
  })
})

describe("ChartBlock の描き直し", () => {
  it("中身が同じまま controlRef だけ替わって再描画しても、作り直さず、出している札も消さない", async () => {
    const control = createRef<ChartTooltipControl>()
    const elementWithNewRef = () => (
      <ChartBlock
        spec={SPEC_ITEMS}
        controlRef={(value) => {
          control.current = value
        }}
      />
    )
    const view = render(elementWithNewRef())
    finishLoading()
    await waitFor(() => {
      expect(instances).toHaveLength(1)
    })
    act(() => {
      control.current?.show(0)
    })
    const shown = activeCalls.length

    view.rerender(elementWithNewRef())
    finishLoading()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(instances).toHaveLength(1)
    expect(instances[0]?.destroy).not.toHaveBeenCalled()
    expect(activeCalls).toHaveLength(shown)

    act(() => {
      control.current?.show(1)
    })
    expect(activeCalls.at(-1)).toEqual([
      { datasetIndex: 0, index: 1 },
      { datasetIndex: 1, index: 1 },
    ])
  })
})

describe("ChartBlock の描くときの動き", () => {
  /** 描いた記録はタブの中で共有なので、件ごとに違う中身を使う。 */
  const specOf = (name: string) => JSON.stringify({ type: "bar", data: { labels: [name] } })

  /** 作った順に、動かして描いたかを並べる。 */
  function recordMotion(): boolean[] {
    const moved: boolean[] = []
    vi.stubGlobal(
      "Chart",
      class extends FakeChart {
        constructor(canvas: unknown, config: { data?: FakeChart["data"]; options?: unknown }) {
          super(canvas, config)
          moved.push(config.options === undefined)
        }
      },
    )
    return moved
  }

  async function waitForDrawn(moved: readonly boolean[], count: number): Promise<void> {
    finishLoading()
    await waitFor(() => {
      expect(moved).toHaveLength(count)
    })
  }

  it("初めて描く中身は動かし、同じ中身を別の ChartBlock が描くときは動かさない", async () => {
    const moved = recordMotion()
    const draft = render(<ChartBlock spec={specOf("草稿と確定版")} />)
    await waitForDrawn(moved, 1)
    draft.unmount()

    render(<ChartBlock spec={specOf("草稿と確定版")} />)
    await waitForDrawn(moved, 2)

    expect(moved).toEqual([true, false])
  })

  it("ほかの画面へ移って戻っても、同じ中身は動かさない", async () => {
    const moved = recordMotion()
    const shownAs = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <ChartBlock spec={specOf("戻る")} />
      </Activity>
    )
    const view = render(shownAs("visible"))
    await waitForDrawn(moved, 1)

    view.rerender(shownAs("hidden"))
    view.rerender(shownAs("visible"))
    await waitForDrawn(moved, 2)

    expect(moved).toEqual([true, false])
  })

  it("付いたあとに中身が変わると、前に描いたことのある中身でも動かす", async () => {
    const moved = recordMotion()
    const view = render(<ChartBlock spec={specOf("つまみ 1")} />)
    await waitForDrawn(moved, 1)

    view.rerender(<ChartBlock spec={specOf("つまみ 2")} />)
    await waitForDrawn(moved, 2)
    view.rerender(<ChartBlock spec={specOf("つまみ 1")} />)
    await waitForDrawn(moved, 3)

    expect(moved).toEqual([true, true, true])
  })

  it("動きを減らす設定では、付いたあとに中身が変わっても動かさない", async () => {
    stubMediaQuery(true, { print: false })
    const moved = recordMotion()
    const view = render(<ChartBlock spec={specOf("減らす 1")} />)
    await waitForDrawn(moved, 1)

    view.rerender(<ChartBlock spec={specOf("減らす 2")} />)
    await waitForDrawn(moved, 2)

    expect(moved).toEqual([false, false])
  })
})

describe("ChartBlock の後片付け", () => {
  it("アンマウントで、作ったインスタンスが1回だけ破棄される", async () => {
    const view = render(<ChartBlock spec={SPEC_A} />)
    finishLoading()
    await waitFor(() => {
      expect(instances).toHaveLength(1)
    })
    expect(instances[0]?.destroy).toHaveBeenCalledTimes(0)
    expect(view.container.firstElementChild?.getAttribute("style")).toBeNull()

    view.unmount()

    expect(instances[0]?.destroy).toHaveBeenCalledTimes(1)
  })

  it("spec が変わると前のインスタンスだけが破棄され、破棄の数は作った数に揃う", async () => {
    const view = render(<ChartBlock spec={SPEC_A} />)
    finishLoading()
    await waitFor(() => {
      expect(instances).toHaveLength(1)
    })

    view.rerender(<ChartBlock spec={SPEC_B} />)
    await waitFor(() => {
      expect(instances).toHaveLength(2)
    })
    expect(instances[0]?.destroy).toHaveBeenCalledTimes(1)
    expect(instances[1]?.destroy).toHaveBeenCalledTimes(0)

    view.unmount()

    expect(instances.map((instance) => instance.destroy.mock.calls.length)).toEqual([1, 1])
  })

  it("読み込みの完了より先にアンマウントされたら、インスタンスを作らない", async () => {
    const view = render(<ChartBlock spec={SPEC_A} />)

    view.unmount()
    finishLoading()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(instances).toHaveLength(0)
  })

  it("JSON が壊れていると failed の表示になり、インスタンスは作られない", async () => {
    const view = render(<ChartBlock spec="{" />)
    finishLoading()

    await waitFor(() => {
      expect(view.container.querySelector("[data-chart-failed='yes']")).not.toBeNull()
    })
    expect(instances).toHaveLength(0)
  })
})

describe("FenceFigure 経由の controlRef", () => {
  it("chart のフェンスでも controlRef から札を頼める", async () => {
    const control = createRef<ChartTooltipControl>()
    render(<FenceFigure language="chart" spec={SPEC_ITEMS} controlRef={control} />)
    finishLoading()
    await waitFor(() => {
      expect(instances).toHaveLength(1)
    })

    act(() => {
      control.current?.show(0)
    })

    expect(activeCalls.at(-1)).toEqual([
      { datasetIndex: 0, index: 0 },
      { datasetIndex: 1, index: 0 },
    ])
  })
})

describe("ChartBlock のキーボード操作", () => {
  async function renderItems() {
    const view = render(<ChartBlock spec={SPEC_ITEMS} />)
    finishLoading()
    await waitFor(() => {
      expect(instances).toHaveLength(1)
    })
    const block = view.container.querySelector<HTMLElement>(".chart-block")
    if (block === null) {
      throw new Error("chart-block が無い")
    }
    return { block, view }
  }

  const lastActive = () => activeCalls.at(-1)

  function press(target: HTMLElement, event: string): void {
    if (event === "blur") {
      fireEvent.blur(target)
    } else {
      fireEvent.keyDown(target, { key: event })
    }
  }

  it("入れ物に tabIndex と操作の説明が付き、ArrowRight で 0 番目の札が出て読み上げにも同じ字が入り、続けて 1 番目へ移る", async () => {
    const { block, view } = await renderItems()

    expect(block.tabIndex).toBe(0)
    expect(view.getByRole("group", { name: "図", description: /矢印/u })).toBe(block)
    press(block, "ArrowRight")
    expect(lastActive()).toEqual([
      { datasetIndex: 0, index: 0 },
      { datasetIndex: 1, index: 0 },
    ])
    expect(block.querySelector("[role='status']")?.textContent).toBe("A\nx 1\ny 3")
    press(block, "ArrowRight")
    expect(lastActive()).toEqual([
      { datasetIndex: 0, index: 1 },
      { datasetIndex: 1, index: 1 },
    ])
  })

  it("Escape と blur で札を消す", async () => {
    const { block } = await renderItems()

    press(block, "ArrowRight")
    press(block, "Escape")
    expect(lastActive()).toEqual([])

    press(block, "ArrowRight")
    press(block, "blur")
    expect(lastActive()).toEqual([])
  })
})
