// お伺い（答え待ちの許可要求と質問）を札と入力欄に出す形の型と、
// フックを介さずに読める純関数（答え待ちの有無・選択肢の札の行・添え書き）。

import type { FigureBlock } from "../../../../../shared/report/report-block.ts"
import type { ReportImageSize, UnshelvedImage } from "../../../../../shared/report/report-image.ts"
import type {
  QuestionBrief,
  QuestionBriefFact,
  QuestionBriefOption,
  QuestionBriefRecommended,
} from "../../../../../shared/session-driver/question-brief.ts"
import {
  FREE_TEXT_OPTION_LABEL,
  isRecommendedLabel,
  sortQuestionOptions,
  type Question,
  withoutRecommendedMark,
} from "../../../../../shared/session-driver/question.ts"
import type { SessionState } from "../../../../../shared/session/session-state.ts"

/**
 * 選択肢1つぶんの札。`label` は SDK へ返す元のラベル（許可要求では「許可」「拒否」）で、`text` は画面に出す字。
 * `text` は末尾のおすすめの印（`withoutRecommendedMark`）を外したもので、外した印は {@link InquiryOptionRow.recommended}。
 * `number` は 1 から振った番号（数字キーで選ぶときの番号）。
 */
export type InquiryOptionRow = {
  readonly number: number
  readonly label: string
  readonly text: string
  readonly recommended: boolean
  readonly description: string
  readonly preview?: string
  readonly selected: boolean
  /** 選ぶとあとで戻せないか（添え書きが無ければ false）。 */
  readonly irreversible: boolean
  readonly figures: readonly FigureBlock[]
}

/** 質問の添え書きのうち、選択肢の外に出す分。選択肢ごとの分は {@link InquiryOptionRow} が持つ。 */
export type InquiryBrief = {
  readonly whyAsk: string
  readonly facts: readonly QuestionBriefFact[]
  readonly recommended?: QuestionBriefRecommended
}

export type InquiryFocusedLabel =
  | { readonly kind: "none" }
  | { readonly kind: "option"; readonly label: string }

/** 許可要求と質問のどちらにもある欄。 */
export type InquiryCommon = {
  /** 答え待ちの id（`PendingAsk.id`）。別の答え待ちに入れ替わった合図として読む。 */
  readonly id: string
  /** 答え待ちが届いた時刻（エポックミリ秒）。 */
  readonly askedAt: number
  readonly multiSelect: boolean
  /** 「1 / 2」。1問でも出す。 */
  readonly progressLabel: string
  readonly questionCount: number
  /** 「戻る」を出すか（2問目以降）。 */
  readonly showBack: boolean
  /** いま見ているのが最後の1問か（答えると全問ぶんを送る）。 */
  readonly last: boolean
  readonly options: readonly InquiryOptionRow[]
  /** 詳細のサーフェスに出す選択肢。触った選択肢、無ければ選んだもののうち札の並びで最後のもの。どちらも無ければ `none`（詳細は出さない）。 */
  readonly focusedLabel: InquiryFocusedLabel
  readonly onFocus: (label: string) => void
  /** サーバと切れているあいだは答えを送らない。選ぶ・戻るは切れていても効く。 */
  readonly link: InquiryLink
  /** 「これで答える」を押せるか（切れているあいだと、何も選ばず何も書いていなければ押せない）。 */
  readonly canAnswer: boolean
  /** 戻せない選択肢を選んでいるあいだ `twice`（⏎ だけでは確定せず、⇧⏎ かクリックで確定する）。 */
  readonly confirm: "once" | "twice"
  readonly onToggle: (label: string) => void
  /** 選んだ瞬間に答える（許可と単一選択。複数選択では使わない）。問いが替わった直後の押下は受け流す。 */
  readonly onChoose: (label: string) => void
  readonly onAnswer: () => void
  readonly onBack: () => void
}

/**
 * 答え待ちが無ければ `none`（札も入力欄の帯も出ない）。
 * `permission` の `targetText` は対象の全文（切り詰めない）。
 */
export type InquiryModel =
  | { readonly kind: "none" }
  | (InquiryCommon & {
      readonly kind: "permission"
      readonly toolName: string
      readonly targetText: string
    })
  /** 自動判定の拒否。入力は持たず、理由の要約だけを出す。 */
  | (InquiryCommon & {
      readonly kind: "denial"
      readonly toolName: string
      readonly reason: string
    })
  | (InquiryCommon & {
      readonly kind: "question"
      readonly header: string
      readonly brief?: InquiryBrief
      readonly imageSizes: readonly ReportImageSize[]
      readonly unshelvedImages: readonly UnshelvedImage[]
      readonly text: string
      /** この問に対して入力欄に書いて記録した答え（まだ送っていない。無ければ空文字）。 */
      readonly writtenAnswer: string
      /** 単一選択の問で、入力欄に字があるあいだ true（札は選択肢を薄くして入力欄の答えで答える旨を出す）。 */
      readonly writing: boolean
      /** 入力欄に書いた字でこの問に答える（最後の1問なら全問ぶんを送る）。 */
      readonly onAnswerWithText: (text: string) => void
      /** この問の判断を任せて確定し、次の問へ進む（最後の1問なら全問ぶんを送る）。入力欄の字は使わず残す。 */
      readonly onEntrust: () => void
      /** 「任せる」の口。おすすめが戻せない案のときは出さない。 */
      readonly entrust: InquiryEntrust
    })

export type InquiryEntrust =
  | { readonly kind: "hidden" }
  | { readonly kind: "offered"; readonly label: string }

/** `offline` の `title` は答える口が押せない理由。 */
export type InquiryLink =
  | { readonly kind: "online" }
  | { readonly kind: "offline"; readonly title: string }

/** 許可する側と拒む側の選択肢のラベル。並びがそのまま番号になる。 */
export type AllowOrDenyLabels = readonly [allow: string, deny: string]

export const PERMISSION_LABELS = ["許可", "拒否"] as const satisfies AllowOrDenyLabels
export const DENIAL_LABELS = ["一度だけ許可", "断る"] as const satisfies AllowOrDenyLabels

/** 答え待ちか自動判定の拒否があり、`useInquiryAnswer` が畳む相手がいるか。 */
export function hasInquiry(state: Pick<SessionState, "pending" | "permissionDenials">): boolean {
  return state.pending[0] !== undefined || state.permissionDenials[0] !== undefined
}

/**
 * 選択肢を札の行へ畳む。並びはおすすめ → それ以外の辞書順（`sortQuestionOptions`）で、番号はその並びで振る。
 *
 * 自由入力（「その他」）の選択肢は札に出さない（自由入力は入力欄が担うので、押しても意味のない札になる）。
 * `sortQuestionOptions` はそれでも通すので、モデルが「その他」を含めてきたかどうかで残りの並びは変わらない。
 */
export function optionRows(
  question: Question,
  selected: readonly string[],
  briefOptions: readonly QuestionBriefOption[],
): readonly InquiryOptionRow[] {
  return sortQuestionOptions(question.options)
    .filter((option) => option.label !== FREE_TEXT_OPTION_LABEL)
    .map((option, index) => {
      const text = withoutRecommendedMark(option.label)
      const briefed = briefOptions.find(
        (candidate) => withoutRecommendedMark(candidate.label) === text,
      )
      return {
        number: index + 1,
        label: option.label,
        text,
        recommended: isRecommendedLabel(option.label),
        description: option.description,
        preview: option.preview,
        selected: selected.includes(option.label),
        irreversible: briefed?.irreversible ?? false,
        figures: briefed?.figures ?? [],
      }
    })
}

export function inquiryBriefOf(brief: QuestionBrief): InquiryBrief {
  return { whyAsk: brief.whyAsk, facts: brief.facts, recommended: brief.recommended }
}
