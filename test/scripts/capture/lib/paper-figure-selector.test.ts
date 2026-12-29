import { Window } from "happy-dom"
import { describe, expect, test } from "vitest"

import { FIGURE_SELECTOR } from "../../../../scripts/capture/lib/paper-figure-selector.ts"

function matchedIds(html: string): readonly string[] {
  const { document } = new Window()
  document.body.innerHTML = html
  return Array.from(document.querySelectorAll(FIGURE_SELECTOR)).map((element) => element.id)
}

describe("FIGURE_SELECTOR", () => {
  test("mermaid・timeline・カードの連鎖の根だけに当たり、子の class と無関係な要素には当たらない", () => {
    expect(
      matchedIds(`
      <pre class="mermaid-figure" id="mermaid"></pre>
      <div class="report-timeline_x1" id="timeline"><div class="report-timeline-axis_x3" id="axis"></div></div>
      <ol class="report-card-chain_x2" id="chain"><li class="report-card-chain-card_x4" id="card"></li></ol>
      <div id="other"></div>`),
    ).toEqual(["mermaid", "timeline", "chain"])
  })

  test("主役の部品9種の根に当たり、子の class には当たらない", () => {
    const roots = [
      "option-compare",
      "decisions",
      "shots",
      "samples",
      "cause-chain",
      "report-claims",
      "halt-point",
      "procedure",
      "task-graph",
    ]

    expect(
      matchedIds(
        roots
          .map(
            (local) =>
              `<div class="_${local}_x1_1" id="${local}"><div class="_${local}-grid_x1_2" id="${local}-child"></div></div>`,
          )
          .join(""),
      ),
    ).toEqual(roots)
  })
})
