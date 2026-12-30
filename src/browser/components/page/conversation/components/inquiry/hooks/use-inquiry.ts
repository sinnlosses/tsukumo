// `<Inquiry>` のロジック。答えのモデルを札・狭い画面の板・広げた板の面へ配り、面ごとのキーの読み替えと広げた板の開閉を持つ。
// 選択の状態と進み方は `useInquiryAnswer` が持つ。
//
// 数字キーと Enter が効くのは、札の中にフォーカスがあるときだけ。Esc は入力欄へフォーカスを戻す（広げた板が開いているあいだは板を閉じる Esc に譲る）。

import { useRef, useState, type Ref } from "react"

import { formatMinutesSeconds } from "../../../../../../../shared/utils/elapsed-time.ts"
import { truncateForDisplay } from "../../../../../../features/current-work/current-work-step.ts"
import { useNowWhile } from "../../../../../../stores/clock.ts"
import { returnFocusToComposerOnEscape } from "../../../../../../stores/composer-focus.ts"
import { useFirstNoteList } from "../../../../../../stores/first-note-seen.ts"
import { useInquiryJump } from "../../../../../../stores/inquiry-jump.ts"
import { isComposingKey } from "../../../../../../utils/composing-key.ts"
import { mergeRefs } from "../../../../../../utils/merge-ref.ts"
import type { InquiryModel, InquiryOptionRow } from "../../../domain/inquiry-answer.ts"
import { mainViewRootOf } from "../../../domain/main-view-focus.ts"
import { useInquiryAnswer } from "../../hooks/use-inquiry-answer.ts"
import { hasDetail, type ShelvedSource } from "../inquiry-detail.tsx"
import { useInquiryScroll } from "./use-inquiry-scroll.ts"
import { useInquiryVisibility } from "./use-inquiry-visibility.ts"

/** 数字キーで選べる選択肢の数字。 */
const CHOICE_KEY = /^[1-9]$/

const CHOICE_NOTE = "選択肢を選んでから ⏎"

export type InquiryProps = {
  /** `none` は狭い画面の板の中に置く形（頭・操作の行・「広げる」を持たない）。 */
  readonly actions: "inline" | "none"
  /** 答え待ちが届いても、カードまで送らない（前のやり取りを読んでいるあいだ）。 */
  readonly staysOnArrival?: boolean
}

export type InquiryView =
  | { readonly kind: "none" }
  | (InquiryShown & { readonly kind: "sheet"; readonly sheet: InquirySection })
  | (InquiryShown & {
      readonly kind: "card"
      readonly card: InquiryCardSection
      readonly board: { readonly kind: "closed" } | InquiryOpenBoard
    })

export type InquiryShown = { readonly inquiry: OpenInquiry; readonly face: InquiryFace }

export type InquiryCardSection = InquirySection & InquiryActions & { readonly onOpen: () => void }

export type InquiryOpenBoard = InquirySection &
  InquiryActions & { readonly kind: "open"; readonly onClose: () => void }

export type OpenInquiry = Exclude<InquiryModel, { readonly kind: "none" }>

/** キーを受ける `<section>`。部品は `event.nativeEvent` を渡す。 */
export type InquirySection = {
  readonly ref: Ref<HTMLElement>
  readonly onKeyDown: (event: KeyboardEvent) => void
}

/** 操作の行の呼び先。広げた板は、最後の問を答える・任せると閉じる。 */
export type InquiryActions = { readonly onAnswer: () => void; readonly onEntrust: () => void }

/** 札と広げた板が同じ中身を描くための畳んだ値（狭い画面の板の中は本文の分だけ読む）。 */
export type InquiryFace = {
  /** 待っている時間（「0:42」）。 */
  readonly waited: string
  /** 「n / N」。1問のときは無い。 */
  readonly progress?: string
  /** 許可要求の対象を表示用に切り詰めたもの。 */
  readonly target?: string
  /** 選択肢のどれかに詳細がある。 */
  readonly detailed: boolean
  readonly detail:
    | { readonly kind: "none" }
    | { readonly kind: "hint" }
    | {
        readonly kind: "focused"
        readonly option: InquiryOptionRow
        readonly imageSource: ShelvedSource
      }
  readonly answerStep: "confirm" | "answer" | "next"
  /** 答える口が押せない理由。 */
  readonly offlineTitle?: string
  /** 選ばずに ⏎ を押したときの理由。選ぶと消える。 */
  readonly choiceNote?: string
  readonly firstNotes: ReturnType<typeof useFirstNoteList>
}

/** 札と板は同じ選択の状態を見る。 */
export function useInquiry(props: InquiryProps): InquiryView {
  const inquiry = useInquiryAnswer()
  const jump = useInquiryJump((state) => state.jump)
  const [expanded, setExpanded] = useState(false)
  const [needChoice, setNeedChoice] = useState("")
  const askId = inquiry.kind === "none" ? undefined : inquiry.id
  const cardRef = useInquiryScroll(inquiry, jump, props.staysOnArrival === true)
  const boardRef = useRef<HTMLElement>(null)
  const visibilityRef = useInquiryVisibility(askId !== undefined && props.actions === "inline")
  const now = useNowWhile(inquiry.kind !== "none")
  const firstNotes = useFirstNoteList(hasTermMark(inquiry) ? ["inquiry-terms"] : [])

  if (inquiry.kind === "none") {
    return { kind: "none" }
  }

  const choiceKey = `${inquiry.id}/${inquiry.progressLabel}`
  if (needChoice !== "" && inquiry.canAnswer) {
    setNeedChoice("")
  }
  const face = faceOf(inquiry, now, firstNotes, needChoice === choiceKey)
  const askNeedChoice = (): void => setNeedChoice(choiceKey)
  const section: InquirySection = {
    // 描画中に ref を関数へ渡すと `react(refs)` が落ちるので、付け外しのときに合わせる。
    ref: (element: HTMLElement | null) => mergeRefs(cardRef, visibilityRef)(element),
    onKeyDown: (event) => {
      if (returnFocusToComposerOnEscape(event)) {
        return
      }
      answerKey(
        event,
        inquiry,
        inquiry.onAnswer,
        () => holdOrLeave(inquiry, cardRef.current),
        askNeedChoice,
      )
    },
  }
  if (props.actions === "none") {
    return { kind: "sheet", inquiry, face, sheet: section }
  }

  const closeBoard = (): void => setExpanded(false)
  const answerOnBoard = (): void => {
    leaveFocusIfCardGoes(inquiry, cardRef.current ?? boardRef.current)
    inquiry.onAnswer()
    if (inquiry.last && inquiry.canAnswer) {
      closeBoard()
    }
  }
  const entrustOnBoard = (): void => {
    leaveFocusIfEntrustGoes(inquiry, cardRef.current ?? boardRef.current)
    entrust(inquiry)
    if (inquiry.kind === "question" && inquiry.last) {
      closeBoard()
    }
  }
  return {
    kind: "card",
    inquiry,
    face,
    card: {
      ...section,
      onAnswer: () => {
        leaveFocusIfCardGoes(inquiry, cardRef.current)
        inquiry.onAnswer()
      },
      onEntrust: () => {
        leaveFocusIfEntrustGoes(inquiry, cardRef.current)
        entrust(inquiry)
      },
      onOpen: () => setExpanded(true),
    },
    board: expanded
      ? {
          kind: "open",
          ref: boardRef,
          onKeyDown: (event) =>
            answerKey(
              event,
              inquiry,
              answerOnBoard,
              () => holdOrLeave(inquiry, boardRef.current),
              askNeedChoice,
            ),
          onAnswer: answerOnBoard,
          onEntrust: entrustOnBoard,
          onClose: closeBoard,
        }
      : { kind: "closed" },
  }
}

/** 数字キーで選び、Enter で答える。`holdFocus` は答える前にフォーカスを札（または板）へ預ける。 */
function answerKey(
  event: KeyboardEvent,
  inquiry: OpenInquiry,
  onAnswer: () => void,
  holdFocus: () => void,
  onNeedChoice: () => void,
): void {
  if (isComposingKey(event) || event.metaKey || event.ctrlKey || event.altKey) {
    return
  }
  if (CHOICE_KEY.test(event.key)) {
    const option = inquiry.options.find((candidate) => String(candidate.number) === event.key)
    if (option !== undefined) {
      event.preventDefault()
      inquiry.onToggle(option.label)
    }
    return
  }
  if (event.key === "Enter" && !(event.target instanceof HTMLButtonElement)) {
    event.preventDefault()
    if (inquiry.confirm === "twice" && !event.shiftKey) {
      return
    }
    if (!inquiry.canAnswer) {
      // 切断中の理由は答える口の `title` が持つ。
      if (inquiry.link.kind === "online") {
        onNeedChoice()
      }
      return
    }
    // 次の問へ進むと、フォーカスしていた選択肢は作り直されて外れる。札そのものへ預けて、続けてキーを受ける。
    holdFocus()
    onAnswer()
  }
}

/** 答える前にフォーカスを預ける。最後の問に答えられるとカードが消えるので根へ、途中の問では札（または板）へ。 */
function holdOrLeave(inquiry: OpenInquiry, holder: HTMLElement | null): void {
  if (inquiry.last && inquiry.canAnswer) {
    focusMainViewRoot(holder)
    return
  }
  holder?.focus({ preventScroll: true })
}

/** 最後の問に答えられるとカードが消える。中にあったフォーカスを、`body` へ落とさずメインビューの根へ移す。 */
function leaveFocusIfCardGoes(inquiry: OpenInquiry, anchor: HTMLElement | null): void {
  if (inquiry.last && inquiry.canAnswer) {
    focusMainViewRoot(anchor)
  }
}

function leaveFocusIfEntrustGoes(inquiry: OpenInquiry, anchor: HTMLElement | null): void {
  if (inquiry.kind === "question" && inquiry.last) {
    focusMainViewRoot(anchor)
  }
}

function focusMainViewRoot(anchor: HTMLElement | null): void {
  if (anchor === null) {
    return
  }
  mainViewRootOf(anchor)?.focus({ preventScroll: true })
}

function entrust(inquiry: OpenInquiry): void {
  if (inquiry.kind === "question") {
    inquiry.onEntrust()
  }
}

/** おすすめの理由か「確かめた」の事実があり、初回の説明を添える。 */
function hasTermMark(inquiry: InquiryModel): boolean {
  return (
    inquiry.kind === "question" &&
    inquiry.brief !== undefined &&
    (inquiry.brief.recommended !== undefined || inquiry.brief.facts.length > 0)
  )
}

function faceOf(
  inquiry: OpenInquiry,
  now: number,
  firstNotes: InquiryFace["firstNotes"],
  choiceAsked: boolean,
): InquiryFace {
  const detailed = inquiry.options.some(hasDetail)
  return {
    waited: waitedText(now - inquiry.askedAt),
    progress: inquiry.questionCount > 1 ? inquiry.progressLabel : undefined,
    target:
      inquiry.kind === "permission" && inquiry.targetText !== ""
        ? truncateForDisplay(inquiry.targetText)
        : undefined,
    detailed,
    detail: detailOf(inquiry, detailed),
    answerStep: inquiry.confirm === "twice" ? "confirm" : inquiry.last ? "answer" : "next",
    offlineTitle: inquiry.link.kind === "offline" ? inquiry.link.title : undefined,
    choiceNote: choiceAsked && !inquiry.canAnswer ? CHOICE_NOTE : undefined,
    firstNotes,
  }
}

/** 触る前は詳細のある選択肢があれば案内、触ったあとはその選択肢に詳細があれば詳細。 */
function detailOf(inquiry: OpenInquiry, detailed: boolean): InquiryFace["detail"] {
  const focusedLabel = inquiry.focusedLabel
  if (focusedLabel.kind === "none") {
    return detailed ? { kind: "hint" } : { kind: "none" }
  }
  const option = inquiry.options.find((candidate) => candidate.label === focusedLabel.label)
  return option !== undefined && hasDetail(option)
    ? { kind: "focused", option, imageSource: imageSourceOf(inquiry) }
    : { kind: "none" }
}

/** 待っている時間を「0:42」の形にする（分は 60 を超えても繰り上げない）。 */
function waitedText(elapsedMs: number): string {
  const seconds = Math.max(0, Math.floor(elapsedMs / 1000))
  return formatMinutesSeconds(seconds)
}

function imageSourceOf(inquiry: OpenInquiry): ShelvedSource {
  return {
    kind: "shelved",
    toolUseId: inquiry.id,
    sizes: inquiry.kind === "question" ? inquiry.imageSizes : [],
    unshelved: inquiry.kind === "question" ? inquiry.unshelvedImages : [],
  }
}
