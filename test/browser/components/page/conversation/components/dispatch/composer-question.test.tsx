import { fireEvent, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { useInquiryDraft } from "../../../../../../../src/browser/components/page/conversation/stores/inquiry-draft.ts"
import { useInquiryJump } from "../../../../../../../src/browser/stores/inquiry-jump.ts"
import type { CharacterInfo } from "../../../../../../../src/shared/character-pack/character.ts"
import type { StampedPendingAsk } from "../../../../../../../src/shared/session-driver/pending-ask.ts"
import { characterInfo, characterPackName } from "../../../../../../fixture/character.ts"
import { typedElement } from "../../../../../../typed-element.ts"
import { renderComposer, resetComposerTest, textArea } from "../../../../../composer-harness.tsx"
import { stubPhoneWidth } from "../../../../../phone-width.ts"
import { PERMISSION_PENDING } from "./composer-pending-harness.ts"

const FIXTURE_CHARACTER: CharacterInfo = characterInfo({
  pack: characterPackName("fictional-pack"),
  name: "架空の名前",
  expressions: [],
  editable: false,
})

// 架空の質問（答え待ち。入力欄は「答えを書く場所」に変わる）。
const QUESTION_PENDING = {
  kind: "question",
  id: "ask-question",
  questions: [
    {
      header: "架空の選択",
      text: "架空の質問",
      multiSelect: false,
      options: [{ label: "A案", description: "架空の説明A", preview: undefined }],
    },
  ],
  briefs: [],
  imageSizes: [],
  unshelvedImages: [],
  askedAt: 0,
} satisfies StampedPendingAsk

afterEach(() => {
  resetComposerTest()
})

describe("Composer（質問とお伺い）", () => {
  it("質問が出ている間は、帯とプレースホルダが「答えを書く場所」に変わる", () => {
    renderComposer({ character: FIXTURE_CHARACTER, pending: [QUESTION_PENDING] })

    expect(
      screen.getByText("架空の名前 が質問しています。選択肢から選ぶか、ここに書いて答えられます"),
    ).toBeDefined()
    expect(screen.getByPlaceholderText("選択肢以外の答えを書く…")).toBeDefined()
    expect(screen.queryByPlaceholderText(/依頼を書く/)).toBeNull()
  })

  it("狭い画面では、質問が出ている間もお伺いの帯を出さず、プレースホルダは「答えを書くか、上で選ぶ」になる", () => {
    stubPhoneWidth(true, true)
    renderComposer({ character: FIXTURE_CHARACTER, pending: [QUESTION_PENDING] })

    expect(screen.queryByRole("button", { name: "選択肢へ" })).toBeNull()
    expect(screen.queryByText(/質問しています/)).toBeNull()
    expect(screen.getByPlaceholderText("答えを書くか、上で選ぶ")).toBeDefined()
  })

  it("許可を待っている間は、帯だけ出て入力欄はふつうの下書きのまま", () => {
    renderComposer({ character: FIXTURE_CHARACTER, pending: [PERMISSION_PENDING] })

    expect(screen.getByText("↓ 架空の名前 が実行の許可を待っています")).toBeDefined()
    expect(screen.getByPlaceholderText(/依頼を書く/)).toBeDefined()
  })

  it("帯の「選択肢へ」は、お伺いのカードへフォーカスを移す通知を出す", () => {
    renderComposer({ pending: [PERMISSION_PENDING] })

    fireEvent.click(screen.getByRole("button", { name: "選択肢へ" }))

    expect(useInquiryJump.getState().jump).toEqual({ signal: 1, focus: true })
  })

  it("質問に答えている間に入力欄へ字が入ると、単一選択で選んでいた札の選択が外れる", () => {
    renderComposer({ pending: [QUESTION_PENDING], turn: { kind: "running", startedAt: 0 } })
    useInquiryDraft.setState({
      draft: {
        pendingId: "ask-question",
        answer: { index: 0, selections: [["A案"]], writtenAnswers: [], entrusted: [] },
      },
    })

    fireEvent.change(screen.getByPlaceholderText("選択肢以外の答えを書く…"), {
      target: { value: "架空の自由な答え" },
    })

    expect(useInquiryDraft.getState().draft?.answer.selections).toEqual([[]])
  })

  it("質問に答えている間の Command+Enter は、依頼ではなく自由入力の答えとして届く", () => {
    const calls: unknown[] = []
    renderComposer(
      // 質問を待っている間もターンは進行中（SDK が答えを待って止まっている）。
      { pending: [QUESTION_PENDING], turn: { kind: "running", startedAt: 0 } },
      (command) => calls.push(command),
    )

    const answerArea = typedElement(
      screen.getByPlaceholderText("選択肢以外の答えを書く…"),
      HTMLTextAreaElement,
      "自由記述の答えの入力欄",
    )
    fireEvent.change(answerArea, { target: { value: "架空の自由な答え" } })
    fireEvent.keyDown(answerArea, { key: "Enter", metaKey: true })

    expect(calls).toEqual([
      {
        procedure: "session.answer",
        id: "ask-question",
        answer: { kind: "answers", answers: [{ kind: "chosen", labels: ["架空の自由な答え"] }] },
      },
    ])
    expect(
      typedElement(
        screen.getByPlaceholderText("選択肢以外の答えを書く…"),
        HTMLTextAreaElement,
        "送ったあとの自由記述の答えの入力欄",
      ).value,
    ).toBe("")
  })

  describe("質問の答え待ちと添付", () => {
    const HELD_NOTICE = "添付は答えと一緒に渡せません（次の依頼に添えて送ります）"
    const QUESTION_STATE = {
      pending: [QUESTION_PENDING],
      turn: { kind: "running", startedAt: 0 },
    } as const

    function attachMemo(): Promise<HTMLElement> {
      const area = document.querySelector("textarea")
      fireEvent.drop(area ?? textArea(), {
        dataTransfer: { types: ["Files"], files: [new File(["架空のメモ"], "memo.md")] },
      })
      return screen.findByText("memo.md")
    }

    it("字で答えると答えは字だけで渡り、添えた札は入力欄に残る", async () => {
      const calls: unknown[] = []
      renderComposer(QUESTION_STATE, (command) => calls.push(command))
      await attachMemo()

      const answerArea = screen.getByPlaceholderText("選択肢以外の答えを書く…")
      fireEvent.change(answerArea, { target: { value: "架空の自由な答え" } })
      fireEvent.keyDown(answerArea, { key: "Enter", metaKey: true })

      expect(calls).toEqual([
        {
          procedure: "session.answer",
          id: "ask-question",
          answer: { kind: "answers", answers: [{ kind: "chosen", labels: ["架空の自由な答え"] }] },
        },
      ])
      expect(screen.getByText("memo.md")).toBeDefined()
    })

    it("答え待ちの質問があり札があるあいだ、1行の知らせが出る", async () => {
      renderComposer(QUESTION_STATE)
      expect(screen.queryByText(HELD_NOTICE)).toBeNull()

      await attachMemo()

      expect(screen.getByText(HELD_NOTICE).getAttribute("role")).toBe("status")
    })

    it("答え待ちが無いと知らせは出ない", async () => {
      renderComposer()
      await attachMemo()

      expect(screen.queryByText(HELD_NOTICE)).toBeNull()
    })

    it("許可の答え待ちでは知らせは出ない", async () => {
      renderComposer({ pending: [PERMISSION_PENDING] })
      await attachMemo()

      expect(screen.queryByText(HELD_NOTICE)).toBeNull()
    })
  })
})
