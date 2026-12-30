import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import type { ReactElement } from "react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { NO_VOICE_SLOT } from "../../../../../../../src/browser/components/page/conversation/components/main-view/domain/voice-slot.ts"
import { TurnCardBody } from "../../../../../../../src/browser/components/page/conversation/components/main-view/turn-card-body.tsx"
import { VoiceBand } from "../../../../../../../src/browser/components/page/conversation/components/voice-band/voice-band.tsx"
import { loadMarkdown } from "../../../../../../../src/browser/features/report/markdown.tsx"
import { useMainViewTurns } from "../../../../../../../src/browser/stores/main-view-turn.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../../src/shared/session/session-state.ts"
import { a2uiParts } from "../../../../../../fixture/a2ui-component.ts"
import {
  reportRecord,
  requestRecord,
  speechRecord,
} from "../../../../../../fixture/session-record.ts"
import { createTestQueryClient } from "../../../../../query-client.tsx"
import { putSession } from "../../../../../session-store.ts"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

const ARROW_FIGURE = a2uiParts(
  { id: "root", component: "Report", conclusion: ["架空の結論"], children: ["s1"] },
  { id: "s1", component: "Section", heading: "架空のセクション", children: ["svg"] },
  {
    id: "svg",
    component: "Svg",
    title: "架空の矢印",
    width: 100,
    height: 40,
    shapes: [{ kind: "line", x1: 0, y1: 20, x2: 90, y2: 20, arrow: true }],
  },
)

const TWO_TURNS = [
  requestRecord({ text: "架空の依頼 甲", turnId: 0 }),
  reportRecord("架空の結論", { components: ARROW_FIGURE }),
  speechRecord({ text: "甲の締めの一言" }),
  requestRecord({ text: "架空の依頼 乙", turnId: 1 }),
  reportRecord("架空の結論", { components: ARROW_FIGURE }),
  speechRecord({ text: "乙の締めの一言" }),
]

/** 記録にあるやり取りを全部、古い順に続けて並べる。 */
function AllTurnBodies(): ReactElement {
  const turns = useMainViewTurns()
  return (
    <>
      {turns.map((turn) => (
        <section key={turn.id} aria-label={`やり取り${String(turn.id)}`}>
          <TurnCardBody
            turn={turn}
            place={
              turn === turns.at(-1)
                ? {
                    kind: "newest",
                    followed: true,
                    freshReport: false,
                    voice: NO_VOICE_SLOT,
                    working: false,
                  }
                : { kind: "past", followed: false }
            }
            requestInRow={false}
          />
        </section>
      ))}
      <VoiceBand />
    </>
  )
}

function renderTwoTurns(): { readonly past: HTMLElement; readonly newest: HTMLElement } {
  putSession({ ...INITIAL_SESSION_STATE, records: TWO_TURNS })
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <AllTurnBodies />
    </QueryClientProvider>,
  )
  return {
    past: screen.getByRole("region", { name: "やり取り0" }),
    newest: screen.getByRole("region", { name: "やり取り1" }),
  }
}

describe("TurnCardBody（2件を並べる）", () => {
  it("声の器へ移るのは最新のセリフ1件だけで、過去のセリフは流れに残る", () => {
    const { past, newest } = renderTwoTurns()

    expect(past.textContent).toContain("架空の依頼 甲")
    expect(past.textContent).toContain("甲の締めの一言")
    expect(newest.textContent).toContain("架空の依頼 乙")
    expect(newest.textContent).not.toContain("乙の締めの一言")
    expect(document.querySelector("[data-voice-slot]")?.textContent).toContain("乙の締めの一言")
  })

  it("立ち絵が従う行の印は、最新のセリフ1件にだけ付く", () => {
    renderTwoTurns()

    const followed = [...document.querySelectorAll("[data-followed]")]
    expect(followed.map((row) => row.textContent.includes("乙の締めの一言"))).toEqual([true])
  })

  it("同じ図の矢じりの定義は、やり取りごとに別の `id` を持ち、線は自分のやり取りの定義を指す", () => {
    const { past, newest } = renderTwoTurns()

    const arrowOf = (body: HTMLElement) => ({
      id: body.querySelector("marker")?.id,
      markerEnd: body.querySelector("line")?.getAttribute("marker-end"),
    })
    expect(arrowOf(past)).toEqual({
      id: "turn-0-report-svg-arrow",
      markerEnd: "url(#turn-0-report-svg-arrow)",
    })
    expect(arrowOf(newest)).toEqual({
      id: "turn-1-report-svg-arrow",
      markerEnd: "url(#turn-1-report-svg-arrow)",
    })
  })
})
