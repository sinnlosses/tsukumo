import { act, renderHook } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import {
  useInquiry,
  type InquiryOpenBoard,
  type InquiryView,
} from "../../../../../../../../src/browser/components/page/conversation/components/inquiry/hooks/use-inquiry.ts"
import { acquireOverlay } from "../../../../../../../../src/browser/lib/open-overlay.ts"
import { useComposerFocus } from "../../../../../../../../src/browser/stores/composer-focus.ts"
import { useSession } from "../../../../../../../../src/browser/stores/session.ts"
import type { StampedPendingAsk } from "../../../../../../../../src/shared/session-driver/pending-ask.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../../../src/shared/session/session-state.ts"
import {
  option,
  permissionPending,
  question,
  questionPending,
} from "../../../../../../../fixture/inquiry-pending.ts"
import { putSession } from "../../../../../../session-store.ts"

const DENIED = { procedure: "session.answer", id: "ask-perm", answer: { kind: "deny" } }

function renderCard(pending: readonly StampedPendingAsk[]): {
  readonly result: { readonly current: InquiryView }
  readonly calls: unknown[]
} {
  const calls: unknown[] = []
  putSession({ ...INITIAL_SESSION_STATE, pending }, (command) => calls.push(command))
  const { result } = renderHook(() => useInquiry({ actions: "inline" }))
  return { result, calls }
}

function shown(view: InquiryView): Extract<InquiryView, { readonly kind: "card" }> {
  if (view.kind !== "card") {
    throw new Error("札が出ている前提の検査")
  }
  return view
}

function openBoard(view: InquiryView): InquiryOpenBoard {
  const { board } = shown(view)
  if (board.kind !== "open") {
    throw new Error("広げた板が開いている前提の検査")
  }
  return board
}

function press(onKeyDown: (event: KeyboardEvent) => void, init: KeyboardEventInit): void {
  act(() => onKeyDown(new KeyboardEvent("keydown", { cancelable: true, ...init })))
}

function pressOnCard(result: { readonly current: InquiryView }, init: KeyboardEventInit): void {
  press(shown(result.current).card.onKeyDown, init)
}

function selected(view: InquiryView): readonly string[] {
  return shown(view)
    .inquiry.options.filter((row) => row.selected)
    .map((row) => row.label)
}

function irreversibleQuestion(): StampedPendingAsk {
  return {
    kind: "question",
    id: "ask-1",
    questions: [question()],
    imageSizes: [],
    unshelvedImages: [],
    askedAt: 0,
    briefs: [
      {
        header: "架空の選択",
        whyAsk: "架空の理由",
        facts: [],
        options: [
          { label: "A案", irreversible: false, figures: [] },
          { label: "B案", irreversible: true, figures: [] },
        ],
      },
    ],
  }
}

function twoQuestions(): StampedPendingAsk {
  return questionPending([
    question({ header: "1問目", options: [option("A案")] }),
    question({ header: "2問目", options: [option("C案")] }),
  ])
}

function setConnection(connection: "open" | "closed"): void {
  act(() => {
    useSession.getState().setConnection(connection)
  })
}

describe("useInquiry のキー", () => {
  it("数字キーでその番号の選択肢を選び、⏎ で答える", () => {
    const { result, calls } = renderCard([permissionPending])

    pressOnCard(result, { key: "2" })
    expect(selected(result.current)).toEqual(["拒否"])

    pressOnCard(result, { key: "Enter" })
    expect(calls).toEqual([DENIED])
  })

  it("修飾キーつきと変換中の数字は選ばず、選ぶ前の ⏎ は送らない", () => {
    const { result, calls } = renderCard([questionPending([question()])])

    for (const init of [
      { key: "1", metaKey: true },
      { key: "1", ctrlKey: true },
      { key: "1", altKey: true },
      { key: "1", isComposing: true },
      { key: "Enter" },
    ]) {
      pressOnCard(result, init)
    }

    expect(selected(result.current)).toEqual([])
    expect(calls).toEqual([])
  })

  it("Safari が変換の確定で送る ⏎（keyCode 229）では答えない", () => {
    const { result, calls } = renderCard([permissionPending])
    pressOnCard(result, { key: "2" })

    pressOnCard(result, { key: "Enter", isComposing: false, keyCode: 229 })

    expect(calls).toEqual([])
  })

  it("選ぶ前の ⏎ は答えず理由を示し、選ぶと消える", () => {
    const { result, calls } = renderCard([permissionPending])
    expect(shown(result.current).face.choiceNote).toBeUndefined()

    pressOnCard(result, { key: "Enter" })

    expect(calls).toEqual([])
    expect(shown(result.current).face.choiceNote).toBeDefined()

    pressOnCard(result, { key: "2" })

    expect(shown(result.current).face.choiceNote).toBeUndefined()
  })

  it("1問目で選ばずに ⏎ を押しても、選んで進んだ2問目には理由を出さない", () => {
    const { result } = renderCard([twoQuestions()])

    pressOnCard(result, { key: "Enter" })
    expect(shown(result.current).face.choiceNote).toBeDefined()

    pressOnCard(result, { key: "1" })
    pressOnCard(result, { key: "Enter" })

    expect(shown(result.current).face.progress).toBe("2 / 2")
    expect(shown(result.current).face.choiceNote).toBeUndefined()
  })

  it("選ぶ前の ⏎ はフォーカスを札へ預けない", () => {
    const { result } = renderCard([permissionPending])
    const card = document.createElement("section")
    card.tabIndex = -1
    document.body.append(card)
    const focus = vi.spyOn(card, "focus")
    const { ref } = shown(result.current).card
    if (typeof ref === "function") {
      act(() => {
        void ref(card)
      })
    }

    pressOnCard(result, { key: "Enter" })

    expect(focus).not.toHaveBeenCalled()
    card.remove()
  })

  it("切断中の選ぶ前の ⏎ は理由を出さない", () => {
    const { result } = renderCard([permissionPending])
    setConnection("closed")

    pressOnCard(result, { key: "Enter" })

    expect(shown(result.current).face.choiceNote).toBeUndefined()
  })

  it("複数選択の質問は、数字キーで入り切りする", () => {
    const { result } = renderCard([questionPending([question({ multiSelect: true })])])

    for (const key of ["1", "2", "1"]) {
      pressOnCard(result, { key })
    }

    expect(selected(result.current)).toEqual(["B案"])
  })

  it("途中の問の ⏎ は送らずに次の問へ進み、「戻る」で前の問へ戻る", () => {
    const { result, calls } = renderCard([twoQuestions()])
    expect(shown(result.current).face.progress).toBe("1 / 2")

    pressOnCard(result, { key: "1" })
    pressOnCard(result, { key: "Enter" })

    expect(calls).toEqual([])
    expect(shown(result.current).face.progress).toBe("2 / 2")

    act(() => shown(result.current).inquiry.onBack())

    expect(shown(result.current).face.progress).toBe("1 / 2")
  })

  it("戻せない案を選ぶと確定の段になり、⏎ だけでは送らず ⇧⏎ で送る", () => {
    const { result, calls } = renderCard([irreversibleQuestion()])

    pressOnCard(result, { key: "2" })
    expect(shown(result.current).face.answerStep).toBe("confirm")

    pressOnCard(result, { key: "Enter" })
    expect(calls).toEqual([])

    pressOnCard(result, { key: "Enter", shiftKey: true })
    expect(calls).toHaveLength(1)
  })

  it("戻せない案から戻せる案へ選び替えると確定の段を抜け、⏎ で送る", () => {
    const { result, calls } = renderCard([irreversibleQuestion()])

    pressOnCard(result, { key: "2" })
    pressOnCard(result, { key: "1" })
    expect(shown(result.current).face.answerStep).toBe("answer")

    pressOnCard(result, { key: "Enter" })
    expect(calls).toHaveLength(1)
  })

  it.each([
    { name: "許可要求", pending: permissionPending, key: "2" },
    { name: "質問", pending: questionPending([question()]), key: "1" },
  ])(
    "サーバと切れているあいだも$nameは数字キーで選べ、⏎ では送らない。繋ぎ直すと送る",
    ({ pending, key }) => {
      const { result, calls } = renderCard([pending])
      setConnection("closed")

      pressOnCard(result, { key })
      expect(selected(result.current)).toHaveLength(1)
      pressOnCard(result, { key: "Enter" })
      expect(calls).toEqual([])

      setConnection("open")
      pressOnCard(result, { key: "Enter" })
      expect(calls).toHaveLength(1)
    },
  )

  it("札の Esc は入力欄へフォーカスを戻す合図を出し、広げた板の Esc は出さない", () => {
    const { result } = renderCard([questionPending([question()])])
    const before = useComposerFocus.getState().signal

    pressOnCard(result, { key: "Escape" })
    expect(useComposerFocus.getState().signal).toBe(before + 1)

    act(() => shown(result.current).card.onOpen())
    press(openBoard(result.current).onKeyDown, { key: "Escape" })
    expect(useComposerFocus.getState().signal).toBe(before + 1)
  })

  it("札の Esc も、修飾キーつきと、重なる面が開いているときは合図を出さない", () => {
    const { result } = renderCard([permissionPending])
    const before = useComposerFocus.getState().signal

    pressOnCard(result, { key: "Escape", metaKey: true })
    pressOnCard(result, { key: "Escape", shiftKey: true })
    const release = acquireOverlay()
    pressOnCard(result, { key: "Escape" })
    release()

    expect(useComposerFocus.getState().signal).toBe(before)
  })
})

describe("useInquiry の広げた板", () => {
  it("最後の問を板で答えると、送って板を閉じる", () => {
    const { result, calls } = renderCard([permissionPending])
    pressOnCard(result, { key: "2" })
    act(() => shown(result.current).card.onOpen())

    act(() => openBoard(result.current).onAnswer())

    expect(calls).toEqual([DENIED])
    expect(shown(result.current).board.kind).toBe("closed")
  })

  it("最後の問を板で任せると、送って板を閉じる", () => {
    const { result, calls } = renderCard([questionPending([question()])])
    act(() => shown(result.current).card.onOpen())

    act(() => openBoard(result.current).onEntrust())

    expect(calls).toEqual([
      {
        procedure: "session.answer",
        id: "ask-1",
        answer: { kind: "answers", answers: [{ kind: "entrusted" }] },
      },
    ])
    expect(shown(result.current).board.kind).toBe("closed")
  })

  it("途中の問を板の ⏎ で答えると、次の問へ進んで板は開いたまま", () => {
    const { result, calls } = renderCard([twoQuestions()])
    act(() => shown(result.current).card.onOpen())

    press(openBoard(result.current).onKeyDown, { key: "1" })
    press(openBoard(result.current).onKeyDown, { key: "Enter" })

    expect(calls).toEqual([])
    expect(shown(result.current).face.progress).toBe("2 / 2")
    expect(shown(result.current).board.kind).toBe("open")
  })
})

describe("useInquiry の待っている時間", () => {
  it("届いてからの経過を「分:秒」に畳む", () => {
    vi.spyOn(Temporal.Now, "instant").mockReturnValue(
      Temporal.Instant.fromEpochMilliseconds(42_000),
    )

    const { result } = renderCard([permissionPending])

    expect(shown(result.current).face.waited).toBe("0:42")
  })
})
