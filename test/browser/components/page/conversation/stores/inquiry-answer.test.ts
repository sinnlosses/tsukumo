import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useComposerDraft } from "../../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import {
  useInquiryAnswer,
  type InquiryModel,
} from "../../../../../../src/browser/components/page/conversation/stores/inquiry-answer.ts"
import {
  useInquiryDraft,
  useInquiryFocus,
} from "../../../../../../src/browser/components/page/conversation/stores/inquiry-draft.ts"
import type { StampedPendingAsk } from "../../../../../../src/shared/session-driver/pending-ask.ts"
import type { StampedPermissionDenial } from "../../../../../../src/shared/session-driver/permission-denial.ts"
import type { QuestionBrief } from "../../../../../../src/shared/session-driver/question-brief.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../src/shared/session/session-state.ts"
import { option, question, questionPending } from "../../../../../fixture/inquiry-pending.ts"
import { type CommandSpy, putSession } from "../../../../session-store.ts"

/**
 * お伺い（答え待ちの許可要求と質問）に対して組み立てる答え（メインビューのカードと入力欄の両方が読み書きする1つの
 * 状態。docs/architecture/browser.md「状態の持ち方」）を、部品を描かずに測る。
 */

afterEach(() => {
  cleanup()
  // 組み立て中の答えはモジュール単位で残るので、次のテストへ持ち越さない。
  useInquiryDraft.setState(useInquiryDraft.getInitialState(), true)
  useInquiryFocus.setState(useInquiryFocus.getInitialState(), true)
})

const PERMISSION_PENDING = {
  kind: "permission",
  id: "ask-perm",
  toolName: "Bash",
  input: { command: "rm -rf /tmp/架空" },
  askedAt: 0,
} satisfies StampedPendingAsk

const chosen = (...labels: string[]) => ({ kind: "chosen" as const, labels })
const answered = (...answers: unknown[]) => ({
  procedure: "session.answer",
  id: "ask-1",
  answer: { kind: "answers", answers },
})

function renderModel(
  pending: readonly StampedPendingAsk[],
  spy: CommandSpy = () => {},
): { readonly current: InquiryModel } {
  putSession({ ...INITIAL_SESSION_STATE, pending }, spy)
  const { result } = renderHook(() => useInquiryAnswer())
  return result
}

function renderRecording(pending: readonly StampedPendingAsk[]): {
  readonly result: { readonly current: InquiryModel }
  readonly calls: unknown[]
} {
  const calls: unknown[] = []
  const result = renderModel(pending, (command) => calls.push(command))
  return { result, calls }
}

function twoQuestions(): StampedPendingAsk {
  return questionPending([
    question({ header: "1問目", options: [option("A案"), option("B案")] }),
    question({ header: "2問目", options: [option("C案"), option("D案")] }),
  ])
}

function asking(model: InquiryModel): Extract<InquiryModel, { kind: "question" }> {
  if (model.kind !== "question") {
    throw new Error("質問が出ている前提の検査")
  }
  return model
}

function permission(model: InquiryModel): Extract<InquiryModel, { kind: "permission" }> {
  if (model.kind !== "permission") {
    throw new Error("許可要求が出ている前提の検査")
  }
  return model
}

describe("useInquiryAnswer の自動判定の拒否", () => {
  const DENIAL = {
    toolUseId: "toolu_denied",
    toolName: "Write",
    reason: "架空の理由",
    deniedAt: 7,
  } satisfies StampedPermissionDenial

  function renderDenial(pending: readonly StampedPendingAsk[]) {
    const calls: unknown[] = []
    putSession({ ...INITIAL_SESSION_STATE, pending, permissionDenials: [DENIAL] }, (command) =>
      calls.push(command),
    )
    const { result } = renderHook(() => useInquiryAnswer())
    return { result, calls }
  }

  it("答え待ちが無ければ、拒否を「一度だけ許可」「断る」の1問として出し、押すと allow / deny で答える", () => {
    const { result, calls } = renderDenial([])
    const model = result.current
    if (model.kind !== "denial") {
      throw new Error("自動判定の拒否が出ている前提の検査")
    }

    expect(model.options.map((row) => `${String(row.number)} ${row.text}`)).toEqual([
      "1 一度だけ許可",
      "2 断る",
    ])
    expect([model.id, model.toolName, model.reason, model.askedAt]).toEqual([
      "toolu_denied",
      "Write",
      "架空の理由",
      7,
    ])
    act(() => model.onChoose("一度だけ許可"))
    act(() => model.onChoose("断る"))
    expect(calls).toEqual([
      { procedure: "session.answer", id: "toolu_denied", answer: { kind: "allow" } },
      { procedure: "session.answer", id: "toolu_denied", answer: { kind: "deny" } },
    ])
  })

  it("答え待ちがあれば、拒否より答え待ちを先に出す", () => {
    expect(renderDenial([PERMISSION_PENDING]).result.current.kind).toBe("permission")
  })
})

describe("useInquiryAnswer の許可要求", () => {
  it("答え待ちが無いときは none", () => {
    expect(renderModel([]).current.kind).toBe("none")
  })

  it("選択肢は「1 許可」「2 拒否」で、対象の全文と届いた時刻を持つ", () => {
    const result = renderModel([{ ...PERMISSION_PENDING, askedAt: 42 }])

    const model = permission(result.current)
    expect(model.options.map((row) => `${String(row.number)} ${row.text}`)).toEqual([
      "1 許可",
      "2 拒否",
    ])
    expect(model.targetText).toBe("rm -rf /tmp/架空")
    expect(model.askedAt).toBe(42)
    expect(model.canAnswer).toBe(false)
  })

  it("選ばずには送らず、選び直したら最後に選んだほうで送る", () => {
    const { result, calls } = renderRecording([PERMISSION_PENDING])

    act(() => permission(result.current).onAnswer())
    expect(calls).toEqual([])

    act(() => permission(result.current).onToggle("拒否"))
    expect(permission(result.current).options.find((row) => row.selected)?.label).toBe("拒否")
    act(() => permission(result.current).onToggle("許可"))
    expect(permission(result.current).options.find((row) => row.selected)?.label).toBe("許可")
    act(() => permission(result.current).onAnswer())

    expect(calls).toEqual([
      { procedure: "session.answer", id: "ask-perm", answer: { kind: "allow" } },
    ])
  })

  it.each([
    ["許可", "allow", "toggle"],
    ["拒否", "deny", "toggle"],
    ["許可", "allow", "choose"],
    ["拒否", "deny", "choose"],
  ] as const)("「%s」を %s の送り方 %s で答える", (label, kind, way) => {
    const { result, calls } = renderRecording([PERMISSION_PENDING])

    if (way === "toggle") {
      act(() => permission(result.current).onToggle(label))
      act(() => permission(result.current).onAnswer())
    } else {
      act(() => permission(result.current).onChoose(label))
    }

    expect(calls).toEqual([{ procedure: "session.answer", id: "ask-perm", answer: { kind } }])
  })
})

describe("useInquiryAnswer の押した瞬間に答える口", () => {
  it("1問だけの単一選択は、選んだ瞬間に答えを送る", () => {
    const { result, calls } = renderRecording([questionPending([question()])])

    act(() => asking(result.current).onChoose("B案"))

    expect(calls).toEqual([answered(chosen("B案"))])
  })

  describe("2問のとき", () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it("1問目は次の問いへ進むだけで送らず、直後の2問目の選択肢は受け流し、400ms 過ぎてから選ぶと全問ぶんを送る", () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
      const { result, calls } = renderRecording([twoQuestions()])

      act(() => asking(result.current).onChoose("A案"))
      expect(calls).toEqual([])
      expect(asking(result.current).header).toBe("2問目")

      act(() => asking(result.current).onChoose("C案"))
      expect(calls).toEqual([])
      expect(asking(result.current).header).toBe("2問目")

      act(() => {
        vi.advanceTimersByTime(400)
      })
      act(() => asking(result.current).onChoose("D案"))
      expect(calls).toEqual([answered(chosen("A案"), chosen("D案"))])
    })
  })

  it("複数選択では何もしない", () => {
    const { result, calls } = renderRecording([questionPending([question({ multiSelect: true })])])

    act(() => asking(result.current).onChoose("A案"))

    expect(calls).toEqual([])
    expect(asking(result.current).options.some((row) => row.selected)).toBe(false)
  })
})

describe("useInquiryAnswer の選択肢", () => {
  it("選択肢はラベルの辞書順に並べ（送られた順ではない）、番号は並べ替えたあとの並びで 1 から振る", () => {
    const result = renderModel([
      questionPending([question({ options: [option("C案"), option("A案"), option("B案")] })]),
    ])

    expect(asking(result.current).options.map((row) => [row.number, row.label])).toEqual([
      [1, "A案"],
      [2, "B案"],
      [3, "C案"],
    ])
  })

  it("自由入力（その他）の選択肢は札に出さない（自由入力は入力欄が担う）", () => {
    const result = renderModel([
      questionPending([question({ options: [option("その他"), option("A案")] })]),
    ])

    expect(asking(result.current).options.map((row) => row.label)).toEqual(["A案"])
  })

  it("ラベル末尾の (Recommended) は字から外しておすすめの印にする（答えは元のラベル）", () => {
    const result = renderModel([
      questionPending([question({ options: [option("A案 (Recommended)"), option("B案")] })]),
    ])

    const [first, second] = asking(result.current).options
    expect(first?.label).toBe("A案 (Recommended)")
    expect(first?.text).toBe("A案")
    expect(first?.recommended).toBe(true)
    expect(second?.recommended).toBe(false)
  })
})

describe("useInquiryAnswer の質問の答え方", () => {
  it("1問・単一選択は、選んでから「これで答える」で送る（選んだ瞬間には送らない）", () => {
    const { result, calls } = renderRecording([questionPending([question()])])

    expect(asking(result.current).canAnswer).toBe(false)
    act(() => asking(result.current).onToggle("B案"))

    expect(calls).toEqual([])
    expect(asking(result.current).options.find((row) => row.label === "B案")?.selected).toBe(true)
    expect(asking(result.current).canAnswer).toBe(true)

    act(() => asking(result.current).onAnswer())

    expect(calls).toEqual([answered(chosen("B案"))])
  })

  it("単一選択は選び直すと前の選択が外れる", () => {
    const result = renderModel([questionPending([question()])])

    act(() => asking(result.current).onToggle("A案"))
    act(() => asking(result.current).onToggle("B案"))

    expect(
      asking(result.current)
        .options.filter((row) => row.selected)
        .map((row) => row.label),
    ).toEqual(["B案"])
  })

  it("複数選択は選んだぶんすべてに印が付き、押し直すと外れる", () => {
    const result = renderModel([questionPending([question({ multiSelect: true })])])

    act(() => asking(result.current).onToggle("A案"))
    act(() => asking(result.current).onToggle("B案"))
    expect(
      asking(result.current)
        .options.filter((row) => row.selected)
        .map((row) => row.label),
    ).toEqual(["A案", "B案"])

    act(() => asking(result.current).onToggle("A案"))
    expect(
      asking(result.current)
        .options.filter((row) => row.selected)
        .map((row) => row.label),
    ).toEqual(["B案"])
  })

  it.each([
    {
      name: "送られた順でも押した順でもなく番号の順",
      options: ["C案", "A案", "B案"],
      pressed: ["B案", "C案", "A案"],
      written: "",
      answer: chosen("A案", "B案", "C案"),
    },
    {
      name: "入力欄に書いた答えはその末尾",
      options: ["C案", "A案", "B案"],
      pressed: ["B案", "C案", "A案"],
      written: "架空の補足",
      answer: chosen("A案", "B案", "C案", "架空の補足"),
    },
    {
      name: "おすすめが先頭",
      options: ["A案", "B案 (Recommended)"],
      pressed: ["A案", "B案 (Recommended)"],
      written: "",
      answer: chosen("B案 (Recommended)", "A案"),
    },
  ])("複数選択の答えは札の並びで送る: $name", ({ options, pressed, written, answer }) => {
    const { result, calls } = renderRecording([
      questionPending([
        question({ multiSelect: true, options: options.map((label) => option(label)) }),
      ]),
    ])

    for (const label of pressed) {
      act(() => asking(result.current).onToggle(label))
    }
    act(() =>
      written === ""
        ? asking(result.current).onAnswer()
        : asking(result.current).onAnswerWithText(written),
    )

    expect(calls).toEqual([answered(answer)])
  })

  it.each([
    {
      name: "単一選択では選択と排他で、前後の空白を落として送る",
      multiSelect: false,
      written: "  架空の自由な答え  ",
      calls: [answered(chosen("架空の自由な答え"))],
    },
    {
      name: "複数選択では選んだラベルの末尾に足す",
      multiSelect: true,
      written: "架空の補足",
      calls: [answered(chosen("A案", "架空の補足"))],
    },
    { name: "空白だけの答えでは何も送らない", multiSelect: false, written: "   ", calls: [] },
  ])("入力欄に書いた答え: $name", ({ multiSelect, written, calls: expected }) => {
    const { result, calls } = renderRecording([questionPending([question({ multiSelect })])])

    act(() => asking(result.current).onToggle("A案"))
    act(() => asking(result.current).onAnswerWithText(written))

    expect(calls).toEqual(expected)
  })

  it("2問は1問ずつ進み、最後に全問ぶんを1回だけ送る（「戻る」で選び直せる）", () => {
    const { result, calls } = renderRecording([twoQuestions()])

    expect(asking(result.current).progressLabel).toBe("1 / 2")
    expect(asking(result.current).showBack).toBe(false)
    expect(asking(result.current).last).toBe(false)

    act(() => asking(result.current).onToggle("A案"))
    act(() => asking(result.current).onAnswer())

    expect(calls).toEqual([])
    expect(asking(result.current).header).toBe("2問目")
    expect(asking(result.current).progressLabel).toBe("2 / 2")
    expect(asking(result.current).showBack).toBe(true)

    // 1問目へ戻ると、選んだものが残っている。
    act(() => asking(result.current).onBack())
    expect(asking(result.current).options.find((row) => row.label === "A案")?.selected).toBe(true)

    act(() => asking(result.current).onToggle("B案"))
    act(() => asking(result.current).onAnswer())
    act(() => asking(result.current).onToggle("D案"))
    act(() => asking(result.current).onAnswer())

    expect(calls).toEqual([answered(chosen("B案"), chosen("D案"))])
  })

  it("1問目を入力欄に書いて答えると、2問目へ進み、書いた答えが札に残る", () => {
    const { result, calls } = renderRecording([twoQuestions()])

    act(() => asking(result.current).onAnswerWithText("架空の自由な答え"))
    expect(asking(result.current).header).toBe("2問目")

    act(() => asking(result.current).onBack())
    expect(asking(result.current).writtenAnswer).toBe("架空の自由な答え")

    act(() => asking(result.current).onAnswer())
    act(() => asking(result.current).onToggle("C案"))
    act(() => asking(result.current).onAnswer())

    expect(calls).toEqual([answered(chosen("架空の自由な答え"), chosen("C案"))])
  })
})

describe("useInquiryAnswer と入力欄の字", () => {
  afterEach(() => {
    useComposerDraft.setState(useComposerDraft.getInitialState(), true)
  })

  function write(text: string): void {
    act(() => useComposerDraft.getState().typeDraft({ text, caret: text.length }))
  }

  it("単一選択は、字があるあいだ writing で、選択が外れ、字を消すと writing だけ戻って選択は戻らない", () => {
    const result = renderModel([questionPending([question()])])
    act(() => asking(result.current).onToggle("A案"))
    expect(asking(result.current).writing).toBe(false)

    write("架空の答え")
    expect(asking(result.current).writing).toBe(true)
    expect(asking(result.current).options.map((row) => row.selected)).toEqual([false, false])

    write("")
    expect(asking(result.current).writing).toBe(false)
    expect(asking(result.current).options.map((row) => row.selected)).toEqual([false, false])
  })

  it("書いているあいだに選択肢を押すと選択は付くが、入力欄の答えで答えると選択肢は使わない", () => {
    const { result, calls } = renderRecording([questionPending([question()])])
    write("架空の答え")
    act(() => asking(result.current).onToggle("B案"))
    expect(asking(result.current).options.map((row) => row.selected)).toEqual([false, true])

    act(() => asking(result.current).onAnswerWithText("架空の答え"))
    expect(calls).toEqual([answered(chosen("架空の答え"))])
  })

  it("書いているあいだに押して付けた選択は、部品の付け直し・答え待ちの作り直し・板の開閉のどれでも、入力欄を空に戻すまで残る", () => {
    const pending = questionPending([question()])
    const result = renderModel([pending])
    write("架空の答え")
    act(() => asking(result.current).onToggle("B案"))
    expect(asking(result.current).options.map((row) => row.selected)).toEqual([false, true])

    // 札や板（`useInquiryAnswer` を呼ぶ部品）が付き直しても外れない。
    const another = renderHook(() => useInquiryAnswer())
    expect(asking(another.result.current).options.map((row) => row.selected)).toEqual([false, true])
    another.unmount()
    const again = renderHook(() => useInquiryAnswer())
    expect(asking(again.result.current).options.map((row) => row.selected)).toEqual([false, true])

    // `pending-changed` で同じ答え待ちが作り直されても外れない。
    putSession({ ...INITIAL_SESSION_STATE, pending: [{ ...pending }] })
    expect(asking(result.current).options.map((row) => row.selected)).toEqual([false, true])

    // 空に戻して、もう一度書き始めたときだけ外れる。
    write("")
    expect(asking(result.current).options.map((row) => row.selected)).toEqual([false, true])
    write("また書く")
    expect(asking(result.current).options.map((row) => row.selected)).toEqual([false, false])
  })

  it("字が入っているあいだに別の答え待ちが届いても、その答え待ちで付けた選択は外れない", () => {
    const result = renderModel([questionPending([question()])])
    write("架空の答え")
    putSession({
      ...INITIAL_SESSION_STATE,
      pending: [{ ...questionPending([question()]), id: "ask-2" }],
    })
    act(() => asking(result.current).onToggle("A案"))
    putSession({
      ...INITIAL_SESSION_STATE,
      pending: [{ ...questionPending([question()]), id: "ask-2" }],
    })
    expect(asking(result.current).options.map((row) => row.selected)).toEqual([true, false])
  })

  it("複数選択は、字を書いても writing にならず選択は残る", () => {
    const result = renderModel([questionPending([question({ multiSelect: true })])])
    act(() => asking(result.current).onToggle("A案"))
    write("架空の答え")

    expect(asking(result.current).writing).toBe(false)
    expect(asking(result.current).options.map((row) => row.selected)).toEqual([true, false])
  })
})

describe("useInquiryAnswer の添え書き", () => {
  const brief = {
    header: "架空の選択",
    whyAsk: "架空の聞く理由",
    facts: [{ text: "架空の事実", basis: "copied" }],
    recommended: { reason: "架空の勧める理由", certainty: "low" },
    options: [
      { label: "A案", irreversible: false, figures: [] },
      { label: "B案", irreversible: true, figures: [] },
    ],
  } satisfies QuestionBrief

  function briefedPending(briefs: readonly QuestionBrief[]): StampedPendingAsk {
    return {
      kind: "question",
      id: "ask-1",
      questions: [question()],
      briefs,
      imageSizes: [],
      unshelvedImages: [],
      askedAt: 0,
    }
  }

  it("header が合う添え書きを、聞く理由・事実・おすすめの理由は質問に、戻せない印は選択肢の行に載せる", () => {
    const model = asking(renderModel([briefedPending([brief])]).current)

    expect(model.brief).toEqual({
      whyAsk: "架空の聞く理由",
      facts: [{ text: "架空の事実", basis: "copied" }],
      recommended: { reason: "架空の勧める理由", certainty: "low" },
    })
    expect(model.options.map((row) => row.irreversible)).toEqual([false, true])
  })

  it("添え書きが無い、または header が合わないときは添え書き無しの形", () => {
    for (const briefs of [[], [{ ...brief, header: "別の質問" }]]) {
      const model = asking(renderModel([briefedPending(briefs)]).current)
      expect(model.brief).toBeUndefined()
      expect(model.options.every((row) => !row.irreversible)).toBe(true)
    }
  })

  it("詳細に出す選択肢は、触る前は無し、触ったあとは触った選択肢、選んだあとは最後に選んだもの", () => {
    const result = renderModel([briefedPending([brief])])
    expect(asking(result.current).focusedLabel).toEqual({ kind: "none" })

    act(() => asking(result.current).onFocus("B案"))
    expect(asking(result.current).focusedLabel).toEqual({ kind: "option", label: "B案" })

    act(() => asking(result.current).onToggle("A案"))
    expect(asking(result.current).focusedLabel).toEqual({ kind: "option", label: "A案" })
  })
})
