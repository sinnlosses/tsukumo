import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { NO_VOICE_SLOT } from "../../../../../../../src/browser/components/page/conversation/components/main-view/domain/voice-slot.ts"
import { useNextStepCards } from "../../../../../../../src/browser/components/page/conversation/stores/next-step-card-list.ts"
import type {
  MainViewReportBody,
  MainViewStep,
  MainViewStepBody,
} from "../../../../../../../src/browser/domain/main-view/main-view-shape.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../../src/shared/session/session-state.ts"
import { bodyTextOf, noRootA2ui } from "../../../../../../fixture/main-view-entry.ts"
import {
  reportRecord,
  requestRecord,
  speechRecord,
} from "../../../../../../fixture/session-record.ts"
import { step, TURN_ID, turn } from "../../../../../../fixture/turn.ts"
import { putSession } from "../../../../../session-store.ts"

// 本物の `Report`（react-markdown 一式と演出の配線を持つ）ではなく、本文だけを描く代役に差し替える。
vi.mock("../../../../../../../src/browser/features/report/report.tsx", () => ({
  Report: (props: { readonly body: MainViewReportBody; readonly favorPressable?: boolean }) => (
    <div data-report-stub="yes" data-favor-pressable={String(props.favorPressable ?? false)}>
      {bodyTextOf(props.body)}
    </div>
  ),
}))

const { Turn } =
  await import("../../../../../../../src/browser/components/page/conversation/components/main-view/turn.tsx")
const { VoiceBand } =
  await import("../../../../../../../src/browser/components/page/conversation/components/voice-band/voice-band.tsx")

afterEach(() => {
  cleanup()
  useNextStepCards.setState(useNextStepCards.getInitialState(), true)
})

describe("Turn（区画「次の一手」）", () => {
  function reportStep(id: number, mark: MainViewStep["mark"]): MainViewStep {
    const body: MainViewStepBody = {
      kind: "text",
      report: { kind: "regions", sections: [], a2ui: noRootA2ui(`架空の本文${String(id)}`) },
      firstLine: `架空の本文${String(id)}`,
      task: { kind: "none" },
      finishedPhase: { kind: "none" },
      changeSummary: { kind: "none" },
      sessionRemaining: { kind: "remaining", text: "架空の残り" },
    }
    return step({ id, body, mark, origin: { kind: "tool-report", toolUseId: "fictional-report" } })
  }

  const steps = [reportStep(0, "interim-kept"), reportStep(1, "final")]

  function section(): HTMLElement | null {
    return screen.queryByRole("region", { name: "次の一手" })
  }

  it("いちばん新しいやり取りの最終レポートの後ろに区画が出て、入力欄の側が読む鍵が載り、外れると降りる", () => {
    putSession(INITIAL_SESSION_STATE)
    const { unmount } = render(<Turn turn={turn(steps)} newest freshReport={false} />)

    const reports = screen.getAllByText(/^架空の本文/u)
    expect(reports.at(-1)?.compareDocumentPosition(section() ?? document.body)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(section()?.textContent).toContain("続ける")
    expect(useNextStepCards.getState().shownKey).toBe(`${String(TURN_ID)}:1`)

    unmount()
    expect(useNextStepCards.getState().shownKey).toBeUndefined()
  })

  it("過去のやり取りには区画が無い", () => {
    putSession(INITIAL_SESSION_STATE)
    render(<Turn turn={turn(steps)} newest={false} freshReport={false} />)

    expect(section()).toBeNull()
    expect(useNextStepCards.getState().shownKey).toBeUndefined()
  })

  it("お願いの札を押せるのは、いちばん新しいやり取りの最終レポートだけ", () => {
    putSession(INITIAL_SESSION_STATE)
    const marks = (newest: boolean): (string | undefined)[] => {
      const { container, unmount } = render(
        <Turn turn={turn(steps)} newest={newest} freshReport={false} />,
      )
      const found = [...container.querySelectorAll<HTMLElement>("[data-report-stub]")].map(
        (report) => report.dataset["favorPressable"],
      )
      unmount()
      return found
    }

    expect(marks(true)).toEqual(["false", "true"])
    expect(marks(false)).toEqual(["false", "false"])
  })

  it("依頼を送って消すと区画が消える", () => {
    putSession(INITIAL_SESSION_STATE)
    render(<Turn turn={turn(steps)} newest freshReport={false} />)

    act(() => {
      useNextStepCards.getState().dismiss()
    })

    expect(section()).toBeNull()
  })

  it("区画が出ているあいだも、締めのセリフは流れから帯へ移り、区画の後ろ（入力欄の側）に出る", () => {
    putSession({
      ...INITIAL_SESSION_STATE,
      records: [
        requestRecord({ turnId: TURN_ID }),
        reportRecord("架空の本文1"),
        speechRecord({ text: "締めの一言" }),
      ],
    })
    const { container } = render(
      <>
        <div data-stream-under-test="yes">
          <Turn
            turn={turn([reportStep(1, "final")])}
            newest
            freshReport={false}
            voice={NO_VOICE_SLOT}
          />
        </div>
        <VoiceBand />
      </>,
    )

    const stream = container.querySelector("[data-stream-under-test]")
    const say = screen.getByText("締めの一言")
    expect(stream?.contains(say)).toBe(false)
    expect(section()?.compareDocumentPosition(say)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(container.querySelector("[data-ends-with-say]")).toBeNull()
  })
})
