import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useComposerDraft } from "../../../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import type {
  MainViewQuestion,
  MainViewReportBody,
} from "../../../../../../../src/browser/domain/main-view/main-view-shape.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../../src/shared/session/session-state.ts"
import { bodyTextOf } from "../../../../../../fixture/main-view-entry.ts"
import { step, turn, turnBodyText } from "../../../../../../fixture/turn.ts"
import { typedElement } from "../../../../../../typed-element.ts"
import { stubPhoneWidth } from "../../../../../phone-width.ts"
import { putSession, type SentCommand } from "../../../../../session-store.ts"

vi.mock("../../../../../../../src/browser/features/report/report.tsx", () => ({
  Report: (props: { readonly body: MainViewReportBody }) => <div>{bodyTextOf(props.body)}</div>,
}))

const { Turn } =
  await import("../../../../../../../src/browser/components/page/conversation/components/main-view/turn.tsx")

afterEach(() => {
  cleanup()
  useComposerDraft.setState(useComposerDraft.getInitialState(), true)
})

function asked(id: number): MainViewQuestion {
  return {
    kind: "question",
    toolUseId: `ask-${String(id)}`,
    questions: [
      {
        header: `見出し${String(id)}`,
        text: "どちらにする？",
        multiSelect: false,
        options: [{ label: "選んだ答え", description: "", preview: undefined }],
      },
    ],
    answers: [{ kind: "chosen", labels: ["選んだ答え"] }],
    briefs: [],
    imageSizes: [],
    unshelvedImages: [],
  }
}

const folded = turn([
  step({
    id: 0,
    body: turnBodyText("中間"),
    mark: "interim-folded",
    actions: [asked(0), asked(1)],
  }),
  step({ id: 2, body: turnBodyText("最終"), mark: "final" }),
])

describe("Turn（答えの投稿の「答え直す」）", () => {
  it("新しいやり取りでは、畳みの中の最後の答えだけに付く", () => {
    putSession(INITIAL_SESSION_STATE)
    const { container } = render(<Turn turn={folded} newest freshReport={false} />)

    const fold = typedElement(container.querySelector(".progress-fold"), HTMLDetailsElement, "畳み")
    expect(fold.textContent).toContain("選んだ答え")
    expect(fold.querySelectorAll("button")).toHaveLength(1)
  })

  it("過去のやり取りでは付かない", () => {
    putSession(INITIAL_SESSION_STATE)
    const { container } = render(<Turn turn={folded} newest={false} freshReport={false} />)

    const redo = [...container.querySelectorAll("button")].filter(
      (button) => button.textContent === "答え直す",
    )
    expect(redo).toHaveLength(0)
  })
})

describe("Turn（狭い画面の答えたカードの「答え直す」）", () => {
  const streamed = turn([step({ id: 0, actions: [asked(0), asked(1)] })])

  it("流れの中では、いちばん新しいやり取りの最後の答えのカードだけに付く", () => {
    stubPhoneWidth(true)
    putSession(INITIAL_SESSION_STATE)
    const { container } = render(<Turn turn={streamed} newest freshReport={false} />)

    expect(redoCardTexts(container)).toEqual([expect.stringContaining("見出し1")])
  })

  it("「作業の経過」の畳みの中でも、最後の答えのカードだけに付く", () => {
    stubPhoneWidth(true)
    putSession(INITIAL_SESSION_STATE)
    const { container } = render(<Turn turn={folded} newest freshReport={false} />)
    const fold = typedElement(container.querySelector(".progress-fold"), HTMLDetailsElement, "畳み")
    fold.open = true

    expect(redoCardTexts(fold)).toEqual([expect.stringContaining("見出し1")])
    expect(redoCardTexts(container)).toHaveLength(1)
  })

  it.each([
    ["流れ", streamed],
    ["畳み", folded],
  ] as const)("過去のやり取りでは、%sのカードに付かない", (_name, past) => {
    stubPhoneWidth(true)
    putSession(INITIAL_SESSION_STATE)
    const { container } = render(<Turn turn={past} newest={false} freshReport={false} />)
    for (const details of container.querySelectorAll("details")) {
      details.open = true
    }

    expect(container.textContent).toContain("見出し1")
    expect(redoCardTexts(container)).toEqual([])
  })

  it("最後の記録に答えが無ければ、そのカードにもひとつ前の答えのカードにも付かない", () => {
    stubPhoneWidth(true)
    putSession(INITIAL_SESSION_STATE)
    const unanswered = turn([step({ id: 0, actions: [asked(0), { ...asked(1), answers: [] }] })])
    const { container } = render(<Turn turn={unanswered} newest freshReport={false} />)

    expect(container.textContent).toContain("見出し1")
    expect(redoCardTexts(container)).toEqual([])
  })

  it("押すと入力欄の下書きに訂正の補足の頭が入り、送られない", () => {
    stubPhoneWidth(true)
    const sent: SentCommand[] = []
    putSession(INITIAL_SESSION_STATE, (command) => {
      sent.push(command)
    })
    render(<Turn turn={streamed} newest freshReport={false} />)

    fireEvent.click(screen.getByRole("button", { name: "答え直す" }))

    expect(useComposerDraft.getState().draft.text).toBe("（答え直し）見出し1: ")
    expect(sent).toEqual([])
  })
})

function redoCardTexts(scope: HTMLElement): readonly string[] {
  return within(scope)
    .queryAllByRole("button", { name: "答え直す" })
    .map((button) => button.closest("section")?.textContent ?? "")
}
