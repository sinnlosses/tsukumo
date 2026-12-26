import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { ReactElement } from "react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { ConversationLayout } from "../../../../../../../src/browser/components/page/conversation/components/conversation-layout/conversation-layout.tsx"
import {
  DEFAULT_SPLIT,
  loadSplit,
} from "../../../../../../../src/browser/components/page/conversation/components/conversation-layout/domain/split.ts"
import { useLayoutSplitReset } from "../../../../../../../src/browser/stores/layout-split-reset.ts"

/**
 * 4領域は中身の判別さえできればよいので、部品名の文字列だけ渡す
 * （`<ConversationLayout>` は他の `features/` を import しない。層のエッジの検査が守る）。
 */
function renderLayout(
  flags: { readonly narrowGround?: boolean; readonly collapseCharacter?: boolean } = {},
): (collapseCharacter: boolean) => void {
  const layout = (collapseCharacter: boolean): ReactElement => (
    <ConversationLayout
      main="main"
      sidebar="sidebar"
      character="character"
      outline="outline"
      dispatch="dispatch"
      inquiry="inquiry"
      inquiryShown={false}
      voice="voice"
      sheet="sheet"
      map="map"
      rail={{ badge: "railBadge" }}
      narrowGround={flags.narrowGround ?? false}
      collapseCharacter={collapseCharacter}
    />
  )
  const { rerender } = render(layout(flags.collapseCharacter ?? false))
  return (collapseCharacter) => {
    rerender(layout(collapseCharacter))
  }
}

/** 仕切りの位置は container の矩形から出るので、happy-dom の 0 のままでは測れない。 */
function stubBoundingRect(element: HTMLElement, width: number, height: number, left = 0): void {
  Object.defineProperty(element, "getBoundingClientRect", {
    configurable: true,
    value: () => ({
      top: 0,
      left,
      width,
      height,
      right: left + width,
      bottom: height,
      x: left,
      y: 0,
    }),
  })
}

function requireElement(element: HTMLElement | null | undefined, what: string): HTMLElement {
  if (element === null || element === undefined) {
    throw new Error(`${what} が見つからない`)
  }
  return element
}

/** 2本の仕切りが動かす器は、中央の列（メインと入力欄を包む）の親。 */
function gridElement(): HTMLElement {
  return requireElement(
    document.querySelector<HTMLElement>('[data-region="main"]')?.parentElement?.parentElement,
    "器",
  )
}

function dragBoth(): void {
  fireEvent.pointerUp(drag("キャラビューとメインビューの境界", 258, 300), {
    clientX: 300,
    clientY: 0,
  })
  fireEvent.pointerUp(drag("メインビューとサイドバーの境界", 770, 700), {
    clientX: 700,
    clientY: 0,
  })
}

function gridWidths(grid: HTMLElement): readonly string[] {
  return [
    grid.style.getPropertyValue("--layout-left-width"),
    grid.style.getPropertyValue("--layout-sidebar-width"),
  ]
}

/** 仕切りの矩形を幅 0 で `from` に置き、そこを掴んで `to` へ動かす（境界と掴む位置をそろえる）。 */
function drag(separator: string, from: number, to: number): HTMLElement {
  const resizer = screen.getByRole("separator", { name: separator })
  stubBoundingRect(resizer, 0, 400, from)
  fireEvent.pointerDown(resizer, { pointerId: 1, clientX: from, clientY: 0 })
  fireEvent.pointerMove(resizer, { clientX: to, clientY: 0 })
  return resizer
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe("ConversationLayout", () => {
  it("柱から開いたサイドバーは、サイドシートの配置先を押しても閉じず、外を押すと閉じる", () => {
    renderLayout()
    fireEvent.click(screen.getByRole("button", { name: "サイドバー" }))

    fireEvent.pointerDown(screen.getByText("sheet"))
    expect(gridElement().getAttribute("data-sidebar-open")).toBe("true")

    fireEvent.pointerDown(screen.getByText("main"))
    expect(gridElement().getAttribute("data-sidebar-open")).toBe("false")
  })

  it("画面に戻す札は置かない", () => {
    renderLayout()
    stubBoundingRect(gridElement(), 1000, 400)

    fireEvent.pointerUp(drag("メインビューとサイドバーの境界", 770, 700), {
      clientX: 700,
      clientY: 0,
    })

    expect(screen.queryByRole("button", { name: /比率を既定に戻す/ })).toBeNull()
  })

  it.each(["キャラビューとメインビューの境界", "メインビューとサイドバーの境界"])(
    "%sをダブルクリックすると、左の列の幅とサイドバーの幅の両方が既定に戻る",
    (separator) => {
      renderLayout()
      const grid = gridElement()
      stubBoundingRect(grid, 1000, 400)
      dragBoth()

      fireEvent.doubleClick(screen.getByRole("separator", { name: separator }))

      expect(loadSplit()).toEqual(DEFAULT_SPLIT)
      expect(gridWidths(grid)).toEqual(["258px", "21.6%"])
    },
  )

  it("コマンドパレットからの合図で既定に戻る。開いた時点までの合図では戻さない", () => {
    useLayoutSplitReset.getState().requestReset()
    renderLayout()
    const grid = gridElement()
    stubBoundingRect(grid, 1000, 400)
    dragBoth()

    expect(loadSplit()).toEqual({ leftPx: 300, sidebar: 30 })

    act(() => {
      useLayoutSplitReset.getState().requestReset()
    })

    expect(loadSplit()).toEqual(DEFAULT_SPLIT)
    expect(gridWidths(grid)).toEqual(["258px", "21.6%"])
  })

  it("ドラッグ中は CSS カスタムプロパティだけが追随し、離したときに保存される", () => {
    renderLayout()
    const grid = gridElement()
    stubBoundingRect(grid, 1000, 400)

    const resizer = drag("メインビューとサイドバーの境界", 770, 700)

    expect(grid.style.getPropertyValue("--layout-sidebar-width")).toBe("30%")
    // 動かしている間は保存しない（効くのは CSS カスタムプロパティだけ）。
    expect(loadSplit()).toEqual(DEFAULT_SPLIT)

    fireEvent.pointerUp(resizer, { clientX: 700, clientY: 0 })

    expect(loadSplit()).toEqual({ ...DEFAULT_SPLIT, sidebar: 30 })
    // 離したあとのレンダーでも動かした位置のまま（state と DOM が食い違わない）。
    expect(grid.style.getPropertyValue("--layout-sidebar-width")).toBe("30%")
  })

  it.each([
    { separator: "キャラビューとメインビューの境界", from: 258, to: 378 },
    { separator: "メインビューとサイドバーの境界", from: 784, to: 700 },
  ])(
    "$separator をドラッグ中に Esc を押すと、始めた幅に戻り保存しない",
    ({ separator, from, to }) => {
      renderLayout()
      const grid = gridElement()
      stubBoundingRect(grid, 1000, 400)

      const resizer = drag(separator, from, to)
      fireEvent.keyDown(document.body, { key: "Escape" })
      fireEvent.pointerUp(resizer, { clientX: to, clientY: 0 })

      expect(gridWidths(grid)).toEqual(["258px", "21.6%"])
      expect(localStorage.getItem("tsukumo-layout-split:v2")).toBeNull()
    },
  )

  it("左の仕切りをドラッグ中に雑談へ切り替えると、左の列の幅は保存値に戻り、保存しない", () => {
    const setCollapse = renderLayout()
    const grid = gridElement()
    stubBoundingRect(grid, 1000, 400)

    const resizer = drag("キャラビューとメインビューの境界", 258, 378)
    expect(gridWidths(grid)).toEqual(["378px", "21.6%"])
    setCollapse(true)
    fireEvent.pointerUp(resizer, { clientX: 378, clientY: 0 })

    expect(gridWidths(grid)).toEqual(["258px", "21.6%"])
    expect(localStorage.getItem("tsukumo-layout-split:v2")).toBeNull()

    setCollapse(false)

    expect(gridWidths(grid)).toEqual(["258px", "21.6%"])
  })

  it("一度も動かさずに離したときは保存しない", () => {
    renderLayout()
    stubBoundingRect(gridElement(), 1000, 400)

    const resizer = screen.getByRole("separator", { name: "メインビューとサイドバーの境界" })
    fireEvent.pointerDown(resizer, { pointerId: 1, clientX: 700, clientY: 0 })
    fireEvent.pointerUp(resizer, { clientX: 700, clientY: 0 })

    expect(localStorage.getItem("tsukumo-layout-split:v2")).toBeNull()
  })

  it.each([{}, { narrowGround: true }])(
    "旗が %j のとき、左の列を描き、仕切りは左の列とサイドバーの2本だけ（やり取りの列に仕切りは無い）",
    (flags) => {
      renderLayout(flags)

      expect(document.querySelector('[data-region="character"]')).not.toBeNull()
      expect(screen.getAllByRole("separator")).toHaveLength(2)
    },
  )

  it("左の列を畳む旗が立つと、左の列と左の仕切りを描かず、サイドバーの仕切りだけ残す", () => {
    renderLayout({ narrowGround: true, collapseCharacter: true })

    expect(document.querySelector('[data-region="character"]')).toBeNull()
    expect(screen.queryByRole("separator", { name: "キャラビューとメインビューの境界" })).toBeNull()
    expect(screen.getByRole("separator", { name: "メインビューとサイドバーの境界" })).toBeDefined()
  })

  it("雑談で畳んだあと旗を外すと、覚えた `--layout-left-width` の幅の左の列が戻る", () => {
    localStorage.setItem("tsukumo-layout-split:v2", JSON.stringify({ leftPx: 320, sidebar: 25 }))
    const setCollapse = renderLayout({ collapseCharacter: true })

    setCollapse(false)

    expect(document.querySelector('[data-region="character"]')).not.toBeNull()
    expect(
      screen.getByRole("separator", { name: "キャラビューとメインビューの境界" }),
    ).toBeDefined()
    expect(gridWidths(gridElement())).toEqual(["320px", "25%"])
  })
})
