import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { useRef, useState, type ReactElement } from "react"
import { afterEach, describe, expect, it } from "vitest"

import {
  LayoutResizer,
  type LayoutResizerValue,
} from "../../../../../src/browser/components/ui/layout-resizer/layout-resizer.tsx"

type HostProps = {
  readonly onCommit: (moves: number, value: number) => void
}

/**
 * ドラッグの最中に描き直される親。`pointerdown` で登録したリスナが当時の props を握ったままだと、
 * `onCommit` は描き直す前の `moves` で呼ばれる。
 */
function Host(props: HostProps): ReactElement {
  const containerRef = useRef<HTMLDivElement>(null)
  const [moves, setMoves] = useState(0)
  return (
    <div ref={containerRef}>
      <LayoutResizer
        orientation="vertical"
        containerRef={containerRef}
        ariaLabel="仕切り"
        resizes="before"
        toValue={(ratio) => ratio * 100}
        onChange={() => {
          setMoves((current) => current + 1)
        }}
        onCommit={(value) => {
          props.onCommit(moves, value)
        }}
        onCancel={() => {}}
        className=""
      />
    </div>
  )
}

afterEach(() => {
  cleanup()
})

function rectOf(width: number, left = 0) {
  return { top: 0, left, width, height: 400, right: left + width, bottom: 400 }
}

function stubRect(element: HTMLElement, rect: ReturnType<typeof rectOf>): void {
  Object.defineProperty(element, "getBoundingClientRect", {
    configurable: true,
    value: () => rect,
  })
}

/** 幅 `width` の入れ物の 600〜610 に、`toValue` が px を返す仕切りを置く。 */
function renderResizer(
  width: number,
  options: {
    readonly keyboardStepPx?: number
    readonly value?: LayoutResizerValue
    readonly resizes?: "before" | "after"
  } = {},
): {
  readonly resizer: HTMLElement
  readonly changed: number[]
  readonly committed: number[]
  readonly cancelled: number[]
} {
  const changed: number[] = []
  const committed: number[] = []
  const cancelled: number[] = []
  function Probe(): ReactElement {
    const containerRef = useRef<HTMLDivElement>(null)
    return (
      <div ref={containerRef}>
        <LayoutResizer
          orientation="vertical"
          containerRef={containerRef}
          ariaLabel="仕切り"
          resizes={options.resizes ?? "before"}
          toValue={(ratio, rect) => ratio * rect.width}
          onChange={(value) => {
            changed.push(value)
          }}
          onCommit={(value) => {
            committed.push(value)
          }}
          onCancel={() => {
            cancelled.push(changed.length)
          }}
          keyboardStepPx={options.keyboardStepPx}
          value={options.value}
          className=""
        />
      </div>
    )
  }
  render(<Probe />)
  const resizer = screen.getByRole("separator", { name: "仕切り" })
  const container = resizer.parentElement
  if (container === null) {
    throw new Error("container が見つからない")
  }
  stubRect(container, rectOf(width))
  stubRect(resizer, rectOf(10, 600))
  return { resizer, changed, committed, cancelled }
}

describe("LayoutResizer", () => {
  it("ドラッグ中に親が描き直されても、離したときに呼ぶのは最新の onCommit", () => {
    const committed: { moves: number; value: number }[] = []
    render(
      <Host
        onCommit={(moves, value) => {
          committed.push({ moves, value })
        }}
      />,
    )
    const resizer = screen.getByRole("separator", { name: "仕切り" })
    const container = resizer.parentElement
    if (container === null) {
      throw new Error("container が見つからない")
    }
    stubRect(container, rectOf(1000))
    stubRect(resizer, rectOf(10, 500))

    fireEvent.pointerDown(resizer, { pointerId: 1, clientX: 500, clientY: 0 })
    fireEvent.pointerMove(resizer, { clientX: 400, clientY: 0 })
    fireEvent.pointerMove(resizer, { clientX: 300, clientY: 0 })
    fireEvent.pointerUp(resizer, { clientX: 300, clientY: 0 })

    expect(committed).toEqual([{ moves: 2, value: 30 }])
  })

  it("toValue が呼び出し側の単位の値を作る（px のような非 % の値も渡せる）", () => {
    const { resizer, committed } = renderResizer(1000)

    fireEvent.pointerDown(resizer, { pointerId: 1, clientX: 600, clientY: 0 })
    fireEvent.pointerMove(resizer, { clientX: 300, clientY: 0 })
    fireEvent.pointerUp(resizer, { clientX: 300, clientY: 0 })

    expect(committed).toEqual([300])
  })

  it.each([
    { button: 1, name: "中ボタン" },
    { button: 2, name: "右ボタン" },
  ])("$name で押して動かしても、値は変わらず保存もしない", ({ button }) => {
    const { resizer, changed, committed } = renderResizer(1000)

    fireEvent.pointerDown(resizer, { pointerId: 1, button, clientX: 600, clientY: 0 })
    fireEvent.pointerMove(resizer, { clientX: 700, clientY: 0 })
    fireEvent.pointerUp(resizer, { clientX: 700, clientY: 0 })

    expect(changed).toEqual([])
    expect(committed).toEqual([])
  })

  it.each([
    { resizes: "before", expected: 601 },
    { resizes: "after", expected: 611 },
  ] as const)(
    "大きさを表す領域が仕切りの $resizes のとき、仕切りの中ほどを掴んで 1px 動かすと境界も 1px だけ動く",
    ({ resizes, expected }) => {
      const { resizer, committed } = renderResizer(1000, { resizes })

      fireEvent.pointerDown(resizer, { pointerId: 1, clientX: 605, clientY: 0 })
      fireEvent.pointerMove(resizer, { clientX: 606, clientY: 0 })
      fireEvent.pointerUp(resizer, { clientX: 606, clientY: 0 })

      expect(committed).toEqual([expected])
    },
  )

  describe("取り消し", () => {
    it.each([
      {
        how: "Esc",
        end: () => fireEvent.keyDown(document.body, { key: "Escape" }),
      },
      {
        how: "pointercancel",
        end: (resizer: HTMLElement) => fireEvent.pointerCancel(resizer, { pointerId: 1 }),
      },
      {
        how: "lostpointercapture",
        end: (resizer: HTMLElement) => fireEvent.lostPointerCapture(resizer, { pointerId: 1 }),
      },
    ])(
      "動かしたあと $how で終わると onCancel を1回だけ呼び、onCommit は呼ばない。そのあと動かして離しても何もしない",
      ({ end }) => {
        const { resizer, changed, committed, cancelled } = renderResizer(1000)

        fireEvent.pointerDown(resizer, { pointerId: 1, clientX: 600, clientY: 0 })
        fireEvent.pointerMove(resizer, { clientX: 650, clientY: 0 })
        end(resizer)
        fireEvent.pointerMove(resizer, { clientX: 700, clientY: 0 })
        fireEvent.pointerUp(resizer, { clientX: 700, clientY: 0 })

        expect(changed).toEqual([650])
        expect(cancelled).toEqual([1])
        expect(committed).toEqual([])
      },
    )

    it("一度も動かさずに Esc で終わると、onCancel も onCommit も呼ばない", () => {
      const { resizer, committed, cancelled } = renderResizer(1000)

      fireEvent.pointerDown(resizer, { pointerId: 1, clientX: 600, clientY: 0 })
      fireEvent.keyDown(document.body, { key: "Escape" })
      fireEvent.pointerUp(resizer, { clientX: 600, clientY: 0 })

      expect(cancelled).toEqual([])
      expect(committed).toEqual([])
    })

    it("ドラッグ中の Esc はほかの受け手へ渡さず、ドラッグしていないときの Esc は素通しする", () => {
      const { resizer } = renderResizer(1000)
      const received: string[] = []
      const listen = (event: KeyboardEvent): void => {
        received.push(event.key)
      }
      document.addEventListener("keydown", listen)

      const idle = fireEvent.keyDown(document.body, { key: "Escape" })
      fireEvent.pointerDown(resizer, { pointerId: 1, clientX: 600, clientY: 0 })
      fireEvent.pointerMove(resizer, { clientX: 650, clientY: 0 })
      const dragging = fireEvent.keyDown(document.body, { key: "Escape" })
      document.removeEventListener("keydown", listen)

      expect(idle).toBe(true)
      expect(dragging).toBe(false)
      expect(received).toEqual(["Escape"])
    })
  })

  describe("矢印キー", () => {
    it("1歩の幅を渡すと仕切りがフォーカスを受け、←→ でいまの位置からその幅ずつ動いて保存する", () => {
      const { resizer, changed, committed } = renderResizer(1000, { keyboardStepPx: 24 })

      expect(resizer.tabIndex).toBe(0)
      fireEvent.keyDown(resizer, { key: "ArrowLeft" })
      fireEvent.keyDown(resizer, { key: "ArrowRight" })
      fireEvent.keyDown(resizer, { key: "ArrowUp" })

      expect(changed).toEqual([576, 624])
      expect(committed).toEqual([576, 624])
    })

    it("1歩の幅を渡さなければフォーカスを受けず、矢印キーでも動かない", () => {
      const { resizer, committed } = renderResizer(1000)

      expect(resizer.tabIndex).toBe(-1)
      fireEvent.keyDown(resizer, { key: "ArrowLeft" })

      expect(committed).toEqual([])
    })
  })

  describe("今の値と可動域", () => {
    it("値を渡すと今の値と可動域を読ませ、Home で下限・End で上限へ動いて保存する", () => {
      const { resizer, changed, committed } = renderResizer(1000, {
        keyboardStepPx: 24,
        value: { now: 600, min: 480, max: 640 },
      })

      expect(resizer.getAttribute("aria-valuenow")).toBe("600")
      expect(resizer.getAttribute("aria-valuemin")).toBe("480")
      expect(resizer.getAttribute("aria-valuemax")).toBe("640")
      expect(fireEvent.keyDown(resizer, { key: "Home" })).toBe(false)
      expect(fireEvent.keyDown(resizer, { key: "End" })).toBe(false)

      expect(changed).toEqual([480, 640])
      expect(committed).toEqual([480, 640])
    })

    it("値を渡さなければ今の値と可動域を出さず、Home・End でも動かない", () => {
      const { resizer, committed } = renderResizer(1000, { keyboardStepPx: 24 })

      expect(resizer.hasAttribute("aria-valuenow")).toBe(false)
      expect(resizer.hasAttribute("aria-valuemin")).toBe(false)
      expect(resizer.hasAttribute("aria-valuemax")).toBe(false)
      expect(fireEvent.keyDown(resizer, { key: "Home" })).toBe(true)
      expect(fireEvent.keyDown(resizer, { key: "End" })).toBe(true)

      expect(committed).toEqual([])
    })
  })
})
