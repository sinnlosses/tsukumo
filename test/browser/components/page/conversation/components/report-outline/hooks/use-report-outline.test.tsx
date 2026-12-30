import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { act, type ReactElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  useReportOutline,
  type ReportOutlineProps,
} from "../../../../../../../../src/browser/components/page/conversation/components/report-outline/hooks/use-report-outline.ts"
import { useReadingTurnStore } from "../../../../../../../../src/browser/components/page/conversation/stores/reading-turn.ts"
import { detailBlockClassName } from "../../../../../../../../src/browser/features/report/markdown.tsx"
import {
  readingSectionOf,
  useReadingSection,
} from "../../../../../../../../src/browser/stores/reading-section.ts"
import { FakeResizeObserver } from "../../../../../../../fixture/fake-resize-observer.ts"

const OUTLINE_PANEL_STORAGE_KEY = "tsukumo-outline-panel:v1"

const ONE_TURN = {
  turns: [
    {
      id: 0,
      title: "架空の依頼",
      result: "done",
      asideCount: 0,
      headedSectionIds: [],
      report: { kind: "none" },
    },
  ],
  readingTurnId: 0,
  folded: false,
  onSelectTurn: () => undefined,
} as const satisfies ReportOutlineProps

// 最後の見出しの下が短く、転がりが縁の上端まで届かない場面を模す。

function rect(top: number): DOMRect {
  return new DOMRect(0, top, 100, 20)
}

function stubRect(element: Element, top: number): void {
  element.getBoundingClientRect = () => rect(top)
}

function Probe(): ReactElement {
  const { rows, navRef, contentRef, onSelect } = useReportOutline(ONE_TURN)
  return (
    <div>
      <nav ref={navRef}>
        {rows.map((entry, index) => (
          <button
            // oxlint-disable-next-line react/no-array-index-key -- 見出しが重なりうる固定の並びを位置で引く検査用の描画
            key={index}
            data-testid={`row-${index}`}
            aria-current={entry.isActive ? "location" : undefined}
            onClick={() => {
              onSelect(index)
            }}
          />
        ))}
      </nav>
      <div ref={contentRef}>
        <div className={detailBlockClassName} data-turn="0">
          <h3>見出し0</h3>
          <p>本文0</p>
          <h3>見出し1</h3>
          <p>本文1</p>
          <h3>見出し2</h3>
          <p>本文2</p>
        </div>
      </div>
    </div>
  )
}

function headings(): readonly HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>("h3")]
}

function row(index: number): HTMLElement {
  const node = document.querySelector(`[data-testid='row-${index}']`)
  if (!(node instanceof HTMLElement)) {
    throw new Error("一覧の行が見つからない")
  }
  return node
}

type ObserverCallback = (
  entries: readonly { readonly target: Element; readonly boundingClientRect: DOMRect }[],
) => void

// happy-dom は交差を計算しないので、観測の登録を控えて、テストが位置を通知する。
class FakeIntersectionObserver {
  static readonly instances: FakeIntersectionObserver[] = []
  readonly targets: Element[] = []
  live = true
  readonly callback: ObserverCallback

  readonly options?: IntersectionObserverInit

  constructor(callback: ObserverCallback, options?: IntersectionObserverInit) {
    this.callback = callback
    this.options = options
    FakeIntersectionObserver.instances.push(this)
  }

  observe(target: Element): void {
    this.targets.push(target)
  }

  disconnect(): void {
    this.live = false
  }
}

function notifyHeadings(elements: readonly Element[]): void {
  const observer = FakeIntersectionObserver.instances.findLast((instance) => instance.live)
  if (observer === undefined) {
    return
  }
  const entries = observer.targets
    .filter((target) => elements.includes(target))
    .map((target) => ({ target, boundingClientRect: target.getBoundingClientRect() }))
  act(() => {
    observer.callback(entries)
  })
}

function liveObserverCount(): number {
  return FakeIntersectionObserver.instances.filter((instance) => instance.live).length
}

async function nextFrame(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        resolve()
      })
    })
  })
}

beforeEach(() => {
  localStorage.removeItem(OUTLINE_PANEL_STORAGE_KEY)
  FakeIntersectionObserver.instances.length = 0
  FakeResizeObserver.instances.length = 0
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver)
  vi.stubGlobal("ResizeObserver", FakeResizeObserver)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.removeItem(OUTLINE_PANEL_STORAGE_KEY)
})

/** 最後の見出しが縁の上端（基準線）まで転がりきらない場面で、その行を押して固定する。 */
function pinLastHeading(): HTMLElement {
  render(<Probe />)
  const [heading0, heading1, heading2] = headings()
  if (heading0 === undefined || heading1 === undefined || heading2 === undefined) {
    throw new Error("見出しが見つからない")
  }
  stubRect(heading0, 0)
  stubRect(heading1, 0)
  stubRect(heading2, 999)
  fireEvent.click(row(2))
  return heading2
}

describe("useReportOutline（押した見出しの固定）", () => {
  it("最後まで転がりきらなくても、押した見出しの行が即座に印を持つ", () => {
    pinLastHeading()

    expect(row(2).getAttribute("aria-current")).toBe("location")
  })

  it("本文が動いても、固定した見出しの位置が変わらなければ固定のまま", async () => {
    pinLastHeading()

    fireEvent.scroll(document)
    await nextFrame()

    expect(row(2).getAttribute("aria-current")).toBe("location")
  })

  it("固定した見出しの位置がずれたら固定を外し、いつもの判定に戻る", async () => {
    const pinned = pinLastHeading()

    // 利用者が自分でスクロールして、固定していた見出しの位置が動いた場面を模す。
    stubRect(pinned, 500)
    fireEvent.scroll(document)
    await nextFrame()
    notifyHeadings(headings())

    expect(row(2).getAttribute("aria-current")).toBeNull()
    expect(row(1).getAttribute("aria-current")).toBe("location")
  })
})

function PanelProbe(): ReactElement {
  const { collapsed, onToggleCollapse } = useReportOutline(ONE_TURN)
  return (
    <button data-testid="toggle" onClick={onToggleCollapse}>
      {collapsed ? "開く" : "畳む"}
    </button>
  )
}

describe("useReportOutline（畳みの保存）", () => {
  it("最初は開いていて、畳む/開くを押すたびに反転し、保存した値を次の読み込みで読み戻す", () => {
    const { unmount } = render(<PanelProbe />)
    expect(screen.getByTestId("toggle").textContent).toBe("畳む")

    fireEvent.click(screen.getByTestId("toggle"))
    expect(screen.getByTestId("toggle").textContent).toBe("開く")
    unmount()

    render(<PanelProbe />)
    expect(screen.getByTestId("toggle").textContent).toBe("開く")
  })
})

function PendingProbe(): ReactElement {
  const { rows, contentRef } = useReportOutline(ONE_TURN)
  return (
    <div>
      <span data-testid="row-count">{rows.length}</span>
      <div ref={contentRef}>
        <div className={detailBlockClassName} data-turn="0">
          <h3>見出し0</h3>
          <div data-testid="later" data-reveal="pending">
            <h3>見出し1</h3>
          </div>
        </div>
      </div>
    </div>
  )
}

describe("useReportOutline（筆が届いた節から並べる）", () => {
  it("届いていない節は行に出さない", () => {
    render(<PendingProbe />)

    expect(screen.getByTestId("row-count").textContent).toBe("1")
  })

  it("届いた印が外れたら、その節の行が増える", async () => {
    render(<PendingProbe />)

    screen.getByTestId("later").removeAttribute("data-reveal")

    await waitFor(() => {
      expect(screen.getByTestId("row-count").textContent).toBe("2")
    })
  })
})

// 閉じたやり取りの札の並び（最終レポート → 経過の畳み。畳みの中に中間レポートの1行の畳み）を模す。
function ProgressFoldProbe(): ReactElement {
  const { rows, contentRef } = useReportOutline(ONE_TURN)
  return (
    <div>
      <ul>
        {rows.map((entry, index) => (
          // oxlint-disable-next-line react/no-array-index-key -- 位置で引く検査用の描画
          <li key={index} data-testid="outline-row">
            {entry.text}
          </li>
        ))}
      </ul>
      <div ref={contentRef}>
        <div data-turn="0">
          <div className={detailBlockClassName}>
            <h3>最終の節A</h3>
            <h4>最終の小節</h4>
            <h3>最終の節B</h3>
          </div>
          <details data-testid="progress-fold">
            <summary>経過 1 件</summary>
            <details data-testid="interim">
              <summary>中間レポート: 架空のフェーズ</summary>
              <div className={detailBlockClassName}>
                <h3>中間の節</h3>
              </div>
            </details>
          </details>
        </div>
      </div>
    </div>
  )
}

function outlineTexts(): readonly string[] {
  return screen.queryAllByTestId("outline-row").map((node) => node.textContent)
}

describe("useReportOutline（経過の畳みのある札）", () => {
  it("経過の畳みが閉じていれば、最終レポートの見出しだけを拾う", () => {
    render(<ProgressFoldProbe />)

    expect(outlineTexts()).toEqual(["最終の節A", "最終の小節", "最終の節B"])
  })

  it("経過の畳みと中の1行の畳みを両方開いたときだけ、中間レポートの見出しが並ぶ", async () => {
    render(<ProgressFoldProbe />)

    screen.getByTestId("interim").setAttribute("open", "")
    await waitFor(() => {
      expect(outlineTexts()).toHaveLength(3)
    })
    screen.getByTestId("progress-fold").setAttribute("open", "")

    await waitFor(() => {
      expect(outlineTexts()).toEqual(["最終の節A", "最終の小節", "最終の節B", "中間の節"])
    })
  })
})

const TWO_TURNS = [ONE_TURN.turns[0], { ...ONE_TURN.turns[0], id: 1 }] as const

function ReadingProbe(props: {
  readonly readingTurnId: number
  readonly folded: boolean
}): ReactElement {
  const { rows, contentRef, onSelect } = useReportOutline({
    ...ONE_TURN,
    turns: TWO_TURNS,
    ...props,
  })
  const form = (turnId: number): string =>
    turnId === props.readingTurnId && props.folded ? "folded" : "open"
  return (
    <div>
      {rows.map((entry, index) => (
        <button
          // oxlint-disable-next-line react/no-array-index-key -- 位置で引く検査用の描画
          key={index}
          data-testid="reading-row"
          onClick={() => {
            onSelect(entry.headingIndex)
          }}
        >
          {entry.text}
        </button>
      ))}
      <div ref={contentRef}>
        {TWO_TURNS.map(({ id }) => (
          <div key={id} className={detailBlockClassName} data-turn={id} data-turn-form={form(id)}>
            <h3>{`やり取り${String(id)}の節`}</h3>
          </div>
        ))}
      </div>
    </div>
  )
}

function readingRowTexts(): readonly string[] {
  return screen.queryAllByTestId("reading-row").map((node) => node.textContent)
}

describe("useReportOutline（読んでいるやり取り）", () => {
  it("番号が替わると見出しが入れ替わり、別のやり取りの見出しは混ざらない", () => {
    const { rerender } = render(<ReadingProbe readingTurnId={0} folded={false} />)
    expect(readingRowTexts()).toEqual(["やり取り0の節"])

    rerender(<ReadingProbe readingTurnId={1} folded={false} />)

    expect(readingRowTexts()).toEqual(["やり取り1の節"])
  })

  it("畳んであるあいだは見出しの行を出さず、開くと出す", () => {
    const { rerender } = render(<ReadingProbe readingTurnId={0} folded />)
    expect(readingRowTexts()).toEqual([])

    rerender(<ReadingProbe readingTurnId={0} folded={false} />)

    expect(readingRowTexts()).toEqual(["やり取り0の節"])
  })

  it("見出しへ送ったら、同じやり取りを読んでいる1件に置き直す", () => {
    stubScrollIntoView()
    render(<ReadingProbe readingTurnId={1} folded={false} />)

    fireEvent.click(screen.getByTestId("reading-row"))

    expect(useReadingTurnStore.getState().chosen?.turnId).toBe(1)
    useReadingTurnStore.setState({ chosen: undefined })
  })
})

function StoreProbe(): ReactElement {
  const { navRef, contentRef, onToggleCollapse } = useReportOutline(ONE_TURN)
  return (
    <div>
      <nav ref={navRef}>
        <button data-testid="toggle" onClick={onToggleCollapse} />
      </nav>
      <div ref={contentRef}>
        <div className={detailBlockClassName} data-turn="0">
          <h3>節0</h3>
          <h4>小節0</h4>
          <h3>節1</h3>
          <h3>節2</h3>
        </div>
      </div>
    </div>
  )
}

function ScrollerProbe(): ReactElement {
  return (
    <div data-region="main">
      <StoreProbe />
    </div>
  )
}

function outlineHeadings(): readonly HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>("h3, h4")]
}

function placeHeadings(tops: readonly number[]): void {
  outlineHeadings().forEach((heading, index) => {
    stubRect(heading, tops[index] ?? 0)
  })
  notifyHeadings(outlineHeadings())
}

function section(): unknown {
  return readingSectionOf(useReadingSection.getState())
}

/** 実際には転がさず、呼ばれた回数と対象だけを記録する（差し替えは `restoreMocks` が戻す）。 */
function stubScrollIntoView() {
  return vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => undefined)
}

function moveHeading(step: "older" | "newer"): void {
  act(() => {
    useReadingSection.getState().move(step)
  })
}

describe("useReportOutline（見出しの観測）", () => {
  it("見出しが増えたときだけ観測し直し、転がしや見出し以外の増減では張り直さない", async () => {
    render(<StoreProbe />)
    const content = document.querySelector(`.${detailBlockClassName}`)
    if (content === null) {
      throw new Error("本文の器が見つからない")
    }
    expect(FakeIntersectionObserver.instances).toHaveLength(1)

    content.append(document.createElement("p"))
    await nextFrame()
    fireEvent.scroll(document)
    await nextFrame()
    expect(FakeIntersectionObserver.instances).toHaveLength(1)

    content.append(document.createElement("h3"))
    await nextFrame()
    expect(FakeIntersectionObserver.instances).toHaveLength(2)
    expect(liveObserverCount()).toBe(1)
  })
})

describe("useReportOutline（器の寸法が変わったときの帯）", () => {
  it("ビューポートも読む線も変わらずスクロールする器の下端だけが動いても、帯の下端を引き直す", () => {
    render(<ScrollerProbe />)
    const scroller = document.querySelector<HTMLElement>('[data-region="main"]')
    if (scroller === null) {
      throw new Error("スクロールする器が見つからない")
    }
    const bottomAt = (bottom: number): void => {
      scroller.getBoundingClientRect = () => new DOMRect(0, 0, 100, bottom)
    }
    const liveMargin = (): string | undefined =>
      FakeIntersectionObserver.instances.findLast((instance) => instance.live)?.options?.rootMargin

    bottomAt(600)
    act(() => {
      for (const observer of FakeResizeObserver.instances) {
        observer.callback()
      }
    })
    const before = liveMargin()

    bottomAt(500)
    act(() => {
      for (const observer of FakeResizeObserver.instances) {
        observer.callback()
      }
    })

    expect(liveMargin()).not.toBe(before)
    expect(liveObserverCount()).toBe(1)
  })
})

describe("useReportOutline（読んでいる節と節の移動）", () => {
  it("上端を通り過ぎた最後の `##` を、転がすと変わる形で store に出す", () => {
    render(<StoreProbe />)
    placeHeadings([-100, -50, 300, 600])
    expect(section()).toEqual({ kind: "shown", text: "節0" })

    placeHeadings([-300, -250, -10, 600])
    expect(section()).toEqual({ kind: "shown", text: "節1" })
  })

  it("どの見出しも通り過ぎていなければ出さない", () => {
    render(<StoreProbe />)
    placeHeadings([300, 400, 500, 600])

    expect(section()).toEqual({ kind: "none" })
  })

  it("列を畳むと outlineCollapsed が真になる", () => {
    render(<StoreProbe />)
    expect(useReadingSection.getState().outlineCollapsed).toBe(false)

    fireEvent.click(screen.getByTestId("toggle"))

    expect(useReadingSection.getState().outlineCollapsed).toBe(true)
  })

  it("`newer`・`older` で `##` も `###` も区別なく前後の見出しへ移り、端では動かない", () => {
    const scrollIntoView = stubScrollIntoView()
    render(<StoreProbe />)
    placeHeadings([-100, 300, 600, 900])

    moveHeading("newer")
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(scrollIntoView.mock.contexts[0]).toBe(outlineHeadings()[1])

    moveHeading("older")
    expect(scrollIntoView.mock.contexts[1]).toBe(outlineHeadings()[0])

    moveHeading("older")
    expect(scrollIntoView).toHaveBeenCalledTimes(2)
  })

  it("どの見出しも通り過ぎていないときの `newer` は最初の見出しへ移る", () => {
    const scrollIntoView = stubScrollIntoView()
    render(<StoreProbe />)
    placeHeadings([300, 400, 500, 600])

    moveHeading("newer")

    expect(scrollIntoView.mock.contexts[0]).toBe(outlineHeadings()[0])
  })

  describe("転がる器の端", () => {
    function renderScrolled(metrics: { scrollTop: number }): HTMLElement {
      render(<ScrollerProbe />)
      const scroller = document.querySelector<HTMLElement>('[data-region="main"]')
      if (scroller === null) {
        throw new Error("スクロールする器が見つからない")
      }
      Object.defineProperty(scroller, "clientHeight", { value: 300, configurable: true })
      Object.defineProperty(scroller, "scrollHeight", { value: 1000, configurable: true })
      Object.defineProperty(scroller, "scrollTop", { value: metrics.scrollTop, configurable: true })
      return scroller
    }

    it("転がし切ると、最後の `##` が上端に届かなくても最後の節を出す", () => {
      renderScrolled({ scrollTop: 700 })
      placeHeadings([-300, -250, -10, 600])

      expect(section()).toEqual({ kind: "shown", text: "節2" })
    })

    it("転がし途中では、上端を通り過ぎた最後の `##` のまま", () => {
      renderScrolled({ scrollTop: 400 })
      placeHeadings([-300, -250, -10, 600])

      expect(section()).toEqual({ kind: "shown", text: "節1" })
    })

    it("上端では出さない", () => {
      renderScrolled({ scrollTop: 0 })
      placeHeadings([300, 400, 500, 600])

      expect(section()).toEqual({ kind: "none" })
    })

    it("`newer` で最後の見出しへ移った後も、転がし切りと同じ節を出す", () => {
      stubScrollIntoView()
      renderScrolled({ scrollTop: 400 })
      placeHeadings([-300, -250, -10, 600])
      moveHeading("newer")

      expect(section()).toEqual({ kind: "shown", text: "節2" })
    })
  })

  it("アンマウントで store を空に戻す", () => {
    const { unmount } = render(<StoreProbe />)
    fireEvent.click(screen.getByTestId("toggle"))

    unmount()

    expect(useReadingSection.getState().headings).toEqual([])
    expect(useReadingSection.getState().outlineCollapsed).toBe(false)
  })
})
