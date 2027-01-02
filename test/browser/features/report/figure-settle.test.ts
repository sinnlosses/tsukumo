import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest"

import { whenFiguresSettled } from "../../../../src/browser/features/report/figure-settle.ts"
import {
  createPaperScroller,
  paperRow,
  type PaperScroller,
} from "../../../fixture/paper-scroller.ts"

const LIMIT_MS = 500

let paper: PaperScroller

beforeEach(() => {
  vi.useFakeTimers()
  paper = createPaperScroller(400)
})

afterEach(() => {
  vi.useRealTimers()
  paper.remove()
})

type Chart = { readonly finish: () => void; readonly fail: () => void }

/** 描いている途中のグラフを、`before` の高さだけ下に置く。 */
function addDrawingChart(before = 0): Chart {
  const block = paperRow(200, { class: "chart-block" })
  const canvas = document.createElement("canvas")
  canvas.dataset["height"] = "150"
  block.append(canvas)
  paper.root.append(paperRow(before), block)
  return {
    finish: () => {
      canvas.dataset["processed"] = "true"
    },
    fail: () => {
      block.dataset["chartFailed"] = "yes"
    },
  }
}

function addDrawingDiagram(): HTMLElement {
  const diagram = document.createElement("pre")
  diagram.className = "mermaid-figure"
  diagram.dataset["height"] = "100"
  paper.root.append(diagram)
  return diagram
}

function wait(): { readonly onSettled: Mock<() => void>; readonly stop: () => void } {
  const onSettled = vi.fn<() => void>()
  return { onSettled, stop: whenFiguresSettled(paper.scroller, paper.root, onSettled, LIMIT_MS) }
}

describe("whenFiguresSettled", () => {
  it("見える図が全部描き終わったら、1回だけ呼ぶ", () => {
    const chart = addDrawingChart()
    const diagram = addDrawingDiagram()
    const { onSettled } = wait()
    chart.finish()
    vi.advanceTimersToNextFrame()
    expect(onSettled).not.toHaveBeenCalled()

    diagram.dataset["processed"] = "true"
    vi.advanceTimersToNextFrame()
    expect(onSettled).toHaveBeenCalledOnce()

    vi.advanceTimersByTime(LIMIT_MS * 2)
    document.dispatchEvent(new Event("visibilitychange"))
    expect(onSettled).toHaveBeenCalledOnce()
  })

  it("待ち始めたあと、次のフレームまでに現れた図も待つ", () => {
    const { onSettled } = wait()
    expect(onSettled).not.toHaveBeenCalled()
    addDrawingChart()

    vi.advanceTimersToNextFrame()

    expect(onSettled).not.toHaveBeenCalled()
  })

  it("読み込みに失敗した図は、上限まで待たない", () => {
    const chart = addDrawingChart()
    const diagram = addDrawingDiagram()
    const { onSettled } = wait()
    chart.fail()
    diagram.remove()

    vi.advanceTimersToNextFrame()

    expect(onSettled).toHaveBeenCalledOnce()
  })

  it("読み込みが遅れる図は、上限で待つのをやめる", () => {
    addDrawingChart()
    const { onSettled } = wait()

    vi.advanceTimersByTime(LIMIT_MS - 1)
    expect(onSettled).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(onSettled).toHaveBeenCalledOnce()
  })

  it.each([
    [
      "先読みの余白より下の図",
      () => {
        addDrawingChart(600)
      },
    ],
    [
      "隠れた部分にあって描かれない図",
      () => {
        addDrawingDiagram().style.display = "none"
      },
    ],
  ])("%sは待たない", (_name, add) => {
    add()
    const { onSettled } = wait()

    vi.advanceTimersToNextFrame()

    expect(onSettled).toHaveBeenCalledOnce()
  })

  it("先読みの余白に入る図は待つ", () => {
    addDrawingChart(599)
    const { onSettled } = wait()

    vi.advanceTimersToNextFrame()

    expect(onSettled).not.toHaveBeenCalled()
  })

  it("待つあいだにページが隠れたら、その場で呼ぶ", () => {
    addDrawingChart()
    const { onSettled } = wait()

    document.dispatchEvent(new Event("visibilitychange"))

    expect(onSettled).toHaveBeenCalledOnce()
  })

  it("待ちをやめたら、描き終わっても上限を過ぎても呼ばない", () => {
    const chart = addDrawingChart()
    const { onSettled, stop } = wait()

    stop()
    chart.finish()
    vi.advanceTimersByTime(LIMIT_MS * 2)
    document.dispatchEvent(new Event("visibilitychange"))

    expect(onSettled).not.toHaveBeenCalled()
  })
})
