// お伺い（答え待ちの許可要求と質問）に対する答えの組み立て。
// お伺いのカードはメインビューに出て、質問の自由入力は入力欄が担うので、1つの状態を2つの領域が読み書きする。
//
// store が持つのは組み立て中の答えだけ（何問目を見ているか・問ごとに選んだラベル・入力欄に書いて記録した答え）。
// 許可要求は選択肢「許可」「拒否」の、自動判定の拒否は「一度だけ許可」「断る」の1問として同じ形で持つ。
// 答え待ちそのものは `SessionState` から来るので、それを読んで画面に出す形へ畳むのは `useInquiryAnswer`。
//
// `answer.answers[i]` は `questions[i]` に対する答え（`PendingAsk` の契約。選んだか任せたか）。
// 複数選択で2つ以上選んだときはそのまま複数の要素として送り、入力欄に書いた文字列は同じ並びの末尾に足す。
// SDK が求める「質問1件に対して1つの文字列」へ畳むのはサーバの役目で、ここで畳むとメインビューに残す記録の側で選択肢と突き合わせられなくなる。

import type { StampedPendingAsk } from "../../../../../../shared/session-driver/pending-ask.ts"
import type { StampedPermissionDenial } from "../../../../../../shared/session-driver/permission-denial.ts"
import type { QuestionAnswer } from "../../../../../../shared/session-driver/question.ts"
import { toolInputText } from "../../../../../domain/tool-summary.ts"
import { useSession, type SessionDispatch } from "../../../../../stores/session.ts"
import {
  inquiryBriefOf,
  optionRows,
  type InquiryCommon,
  type InquiryEntrust,
  type InquiryFocusedLabel,
  type InquiryLink,
  type InquiryModel,
  type InquiryOptionRow,
} from "../../domain/inquiry-answer.ts"
import { LINK_LOST_TITLE } from "../../domain/link-lost-title.ts"
import { useComposerDraft } from "../../stores/composer-draft.ts"
import {
  holdChoices,
  isChoiceHeld,
  useInquiryDraft,
  useInquiryFocus,
  type DraftAnswer,
  type InquiryFocus,
} from "../../stores/inquiry-draft.ts"

/**
 * 答え待ちを先に、無ければ自動判定の拒否の先頭を畳む（答え待ちは SDK が応答を待って止まっているので先に答えてもらう）。
 */
export function useInquiryAnswer(): InquiryModel {
  const pending = useSession((session) => session.state.pending[0])
  const denial = useSession((session) => session.state.permissionDenials[0])
  const dispatch = useSession((session) => session.dispatch)
  const connected = useSession((session) => session.connection === "open")
  const draft = useInquiryDraft((state) => state.draft)
  const touched = useInquiryFocus((state) => state.focus)
  const composerWriting = useComposerDraft((state) => state.draft.text !== "")
  const sender = { dispatch, link: connected ? ONLINE : OFFLINE }

  if (pending === undefined) {
    if (denial === undefined) {
      return { kind: "none" }
    }
    const answer = draft?.pendingId === denial.toolUseId ? draft.answer : EMPTY_DRAFT_ANSWER
    return denialModel(
      denial,
      {
        answer,
        setAnswer: (next) => {
          useInquiryDraft.setState({ draft: { pendingId: denial.toolUseId, answer: next } })
        },
      },
      sender,
    )
  }
  // 別の答え待ちに対して組み立てていた答えは読まない（別の答え待ちが来た・答え終わった）。
  const answer = draft?.pendingId === pending.id ? draft.answer : EMPTY_DRAFT_ANSWER
  const setAnswer = (next: DraftAnswer): void => {
    useInquiryDraft.setState({ draft: { pendingId: pending.id, answer: next } })
  }
  return pending.kind === "permission"
    ? permissionModel(pending, { answer, setAnswer }, sender)
    : questionModel(pending, { answer, setAnswer }, touched, composerWriting, sender)
}

/** 許可する側と拒む側の選択肢のラベル。並びがそのまま番号になる。 */
type AllowOrDenyLabels = readonly [allow: string, deny: string]

const PERMISSION_LABELS = ["許可", "拒否"] as const satisfies AllowOrDenyLabels
const DENIAL_LABELS = ["一度だけ許可", "断る"] as const satisfies AllowOrDenyLabels

const EMPTY_DRAFT_ANSWER: DraftAnswer = {
  index: 0,
  selections: [],
  writtenAnswers: [],
  entrusted: [],
}

const ONLINE = { kind: "online" } as const satisfies InquiryLink
const OFFLINE = { kind: "offline", title: LINK_LOST_TITLE } as const satisfies InquiryLink

type InquiryDraft = {
  readonly answer: DraftAnswer
  readonly setAnswer: (next: DraftAnswer) => void
}

/** 答えの送り口。`link` が `offline` のあいだは送らない。 */
type InquirySender = {
  readonly dispatch: SessionDispatch
  readonly link: InquiryLink
}

/** 許可要求1件を、選択肢「許可」「拒否」の1問として畳む。 */
function permissionModel(
  pending: Extract<StampedPendingAsk, { readonly kind: "permission" }>,
  draft: InquiryDraft,
  sender: InquirySender,
): InquiryModel {
  return {
    ...allowOrDeny(pending.id, pending.askedAt, PERMISSION_LABELS, draft, sender),
    kind: "permission",
    toolName: pending.toolName,
    targetText: toolInputText(pending.toolName, pending.input),
  }
}

/** 自動判定の拒否1件を、選択肢「一度だけ許可」「断る」の1問として畳む。 */
function denialModel(
  denial: StampedPermissionDenial,
  draft: InquiryDraft,
  sender: InquirySender,
): InquiryModel {
  return {
    ...allowOrDeny(denial.toolUseId, denial.deniedAt, DENIAL_LABELS, draft, sender),
    kind: "denial",
    toolName: denial.toolName,
    reason: denial.reason,
  }
}

/** 選択肢2つ（先が許可・後が拒否）の1問。選んだ答えは `allow` / `deny` として送る。 */
function allowOrDeny(
  id: string,
  askedAt: number,
  labels: AllowOrDenyLabels,
  draft: InquiryDraft,
  sender: InquirySender,
): InquiryCommon {
  const chosen = draft.answer.selections[0]?.[0]
  const [allowLabel] = labels
  const send = (label: string): void => {
    if (sender.link.kind === "offline") {
      return
    }
    void sender.dispatch.session.answer({
      id,
      answer: { kind: label === allowLabel ? "allow" : "deny" },
    })
  }
  return {
    id,
    askedAt,
    multiSelect: false,
    progressLabel: "1 / 1",
    questionCount: 1,
    showBack: false,
    last: true,
    focusedLabel: { kind: "option", label: chosen ?? allowLabel },
    onFocus: () => {},
    options: labels.map((label, index) => ({
      number: index + 1,
      label,
      text: label,
      recommended: false,
      description: "",
      preview: undefined,
      selected: chosen === label,
      irreversible: false,
      figures: [],
    })),
    link: sender.link,
    canAnswer: sender.link.kind === "online" && chosen !== undefined,
    confirm: "once",
    onToggle: (label) => {
      draft.setAnswer({ ...draft.answer, selections: [[label]] })
    },
    onChoose: send,
    onAnswer: () => {
      if (chosen === undefined) {
        return
      }
      send(chosen)
    },
    onBack: () => {},
  }
}

/** 答え待ちの質問1件ぶんを、札と入力欄がそのまま置ける形へ畳む。 */
function questionModel(
  pending: Extract<StampedPendingAsk, { readonly kind: "question" }>,
  draft: InquiryDraft,
  touched: InquiryFocus,
  composerWriting: boolean,
  sender: InquirySender,
): InquiryModel {
  const questions = pending.questions
  const index = Math.min(draft.answer.index, questions.length - 1)
  const question = questions[index]
  if (question === undefined) {
    return { kind: "none" }
  }

  const selected = draft.answer.selections[index] ?? []
  const writtenAnswer = draft.answer.writtenAnswers[index] ?? ""
  const last = index === questions.length - 1

  const answersWith = (current: QuestionAnswer) =>
    questions.map((_, i) => {
      const answer = i === index ? current : savedAnswer(draft.answer, i)
      return answer.kind === "chosen"
        ? { kind: "chosen" as const, labels: [...answer.labels] }
        : answer
    })

  /**
   * この問の答え（選んだラベルと、入力欄に書いた答え。または任せた）を確定して次へ進む。
   * 最後の1問なら全問ぶんを1回で送る。
   */
  const advance = (choices: readonly string[], written: string, entrust = false): void => {
    if (sender.link.kind === "offline") {
      return
    }
    if (!last) {
      draft.setAnswer({
        index: index + 1,
        selections: entrust
          ? draft.answer.selections
          : replaced(draft.answer.selections, index, choices, []),
        writtenAnswers: entrust
          ? draft.answer.writtenAnswers
          : replaced(draft.answer.writtenAnswers, index, written, ""),
        entrusted: replaced(draft.answer.entrusted, index, entrust, false),
      })
      holdChoices(pending.id, index + 1)
      return
    }
    void sender.dispatch.session.answer({
      id: pending.id,
      answer: {
        kind: "answers",
        answers: answersWith(
          entrust
            ? { kind: "entrusted" }
            : { kind: "chosen", labels: written === "" ? choices : [...choices, written] },
        ),
      },
    })
  }

  const canAnswer = sender.link.kind === "online" && (selected.length > 0 || writtenAnswer !== "")
  const brief = pending.briefs.find((candidate) => candidate.header === question.header)
  const options = optionRows(question, selected, brief?.options ?? [])
  const touchedLabel =
    touched.kind === "touched" && touched.pendingId === pending.id && touched.index === index
      ? options.find((option) => option.label === touched.label)?.label
      : undefined
  const setFocus = (label: string): void => {
    useInquiryFocus.setState({ focus: { kind: "touched", pendingId: pending.id, index, label } })
  }

  return {
    kind: "question",
    id: pending.id,
    askedAt: pending.askedAt,
    header: question.header,
    brief: brief === undefined ? undefined : inquiryBriefOf(brief),
    imageSizes: pending.imageSizes,
    unshelvedImages: pending.unshelvedImages,
    text: question.text,
    multiSelect: question.multiSelect,
    progressLabel: `${String(index + 1)} / ${String(questions.length)}`,
    questionCount: questions.length,
    showBack: index > 0,
    last,
    options,
    focusedLabel: focusedLabelOf(touchedLabel ?? selected.at(-1)),
    onFocus: setFocus,
    writtenAnswer,
    writing: !question.multiSelect && composerWriting,
    link: sender.link,
    canAnswer,
    confirm: options.some((option) => option.selected && option.irreversible) ? "twice" : "once",
    entrust: entrustOf(options),
    onToggle: (label) => {
      setFocus(label)
      // 単一選択は選び直しで置き換え、複数選択は押すたびに入り切りする。
      // どちらも選んだ時点で送らない（送るのは「これで答える」と入力欄の「答える」だけ）。
      const next = question.multiSelect
        ? options
            .map((row) => row.label)
            .filter((candidate) =>
              candidate === label ? !selected.includes(candidate) : selected.includes(candidate),
            )
        : [label]
      draft.setAnswer({
        index,
        selections: replaced(draft.answer.selections, index, next, []),
        // 選択肢を選び直したら、入力欄に書いて記録した答えは捨てる。
        writtenAnswers: question.multiSelect
          ? draft.answer.writtenAnswers
          : replaced(draft.answer.writtenAnswers, index, "", ""),
        entrusted: replaced(draft.answer.entrusted, index, false, false),
      })
    },
    onChoose: (label) => {
      if (question.multiSelect || isChoiceHeld(pending.id, index)) {
        return
      }
      advance([label], "")
    },
    onAnswer: () => {
      if (!canAnswer) {
        return
      }
      advance(selected, writtenAnswer)
    },
    onBack: () => {
      draft.setAnswer({ ...draft.answer, index: Math.max(0, index - 1) })
    },
    onEntrust: () => {
      advance([], "", true)
    },
    onAnswerWithText: (written) => {
      const trimmed = written.trim()
      if (trimmed === "") {
        return
      }
      // 単一選択は「選択肢」と「入力欄に書いた答え」の排他（書いたほうを採る）。
      advance(question.multiSelect ? selected : [], trimmed)
    },
  }
}

/**
 * 「任せる」の口。SDK へ返す文（`ENTRUSTED_ANSWER`）は、おすすめがあればそれを、無ければ戻せる案を選ぶ。
 * 選ばれる案を名指せるのは、おすすめ（並びの先頭）があるときだけ。
 */
function entrustOf(options: readonly InquiryOptionRow[]): InquiryEntrust {
  const recommended = options.find((option) => option.recommended)
  if (recommended === undefined) {
    return { kind: "offered", label: ENTRUST_UNNAMED_LABEL }
  }
  return recommended.irreversible
    ? { kind: "hidden" }
    : { kind: "offered", label: `おすすめに任せる（${recommended.text}）` }
}

const ENTRUST_UNNAMED_LABEL = "任せる（戻せる案から選ぶ）"

function focusedLabelOf(label?: string): InquiryFocusedLabel {
  return label === undefined ? { kind: "none" } : { kind: "option", label }
}

function savedAnswer(answer: DraftAnswer, target: number): QuestionAnswer {
  if (answer.entrusted[target] === true) {
    return { kind: "entrusted" }
  }
  const written = answer.writtenAnswers[target] ?? ""
  const selected = answer.selections[target] ?? []
  return { kind: "chosen", labels: written === "" ? selected : [...selected, written] }
}

/**
 * 並びの `target` 番目だけ差し替える。まだ届いていない位置は `filler` で埋める。
 * 問ごとの答えは触った問だけ入るので、後ろの問から先に触られることがある。
 */
function replaced<T>(values: readonly T[], target: number, value: T, filler: T): readonly T[] {
  const length = Math.max(values.length, target + 1)
  return Array.from({ length }, (_, i) => (i === target ? value : (values[i] ?? filler)))
}
