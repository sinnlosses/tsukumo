// `<TurnStatus>` のロジック。経過時間の刻みと、「新規」の席・円形のボタンに出すものを畳んだ値にして返す。
//
// 経過時間と再試行中の知らせを出すのは雑談モードのときだけ。
// 1秒の刻みはローカルなタイマーで、`SessionState` に秒数は持たない。
//
// 押す先を決めるのもここ。
// 円の送信は `type="submit"` で、押すと `<Composer>` の `onSubmit` がそのまま依頼を送る（この部品は `<form>` の中に置かれることを前提にする）。
// ターンを止められるあいだ（進行中で、質問の答え待ちでない）の中断は、仕事では「新規」の席に出して円は送信のままにし、雑談では円に出す。
// React は同じ位置の DOM の button を使い回すので、役が替わった直後（`SEND_HOLD_MS`）の押下は数えない（`holdingPress`）。
// 中断に替わった直後は押しても中断せず、中断を押して元の役に戻った直後は押しても何もしない。
// 保留が掛かるのは役が替わるボタンだけで、仕事では席、雑談では円。
//
// API の知らせもこの行に出す。出すのは1つだけで、強いほうを選ぶ（`turnStatusNotice`）。
// 仕事のときは利用上限だけで、再試行中と失敗の理由も出すのは雑談モードのときだけ。

import { useState } from "react"

import type { ApiTrouble } from "../../../../../../../shared/session-driver/api-trouble.ts"
import type { RateLimit } from "../../../../../../../shared/session-driver/rate-limit.ts"
import {
  isTurnCounting,
  turnElapsedLabel,
  turnElapsedText,
} from "../../../../../../../shared/session/turn-elapsed.ts"
import type { TurnProgress } from "../../../../../../../shared/session/turn-progress.ts"
import { LINK_LOST_TITLE, LINK_REFUSED_TITLE } from "../../../../../../domain/link-lost-title.ts"
import { turnFailureLabel } from "../../../../../../domain/turn-failure-label.ts"
import { isTurnInterruptible } from "../../../../../../domain/turn-interrupt.ts"
import { useExternalSync } from "../../../../../../hooks/use-external-sync.ts"
import { useNowWhile } from "../../../../../../stores/clock.ts"
import { useSession } from "../../../../../../stores/session.ts"
import { apiRetryNotice, turnFailureDetail } from "../../../domain/api-error-label.ts"
import { rateLimitResetText, rateLimitSubject } from "../../../domain/rate-limit-label.ts"
import { sendableText } from "../../../domain/sendable-text.ts"
import { useComposerDraft } from "../../../stores/composer-draft.ts"
import { useInquiryAnswer } from "../../hooks/use-inquiry-answer.ts"

const SEND_LABEL = "送信"
/** 答え待ちの質問があるあいだの送るボタンの字（最後の1問なら「答える」、手前なら「次へ」）。 */
const ANSWER_LABEL = "答える"
const NEXT_LABEL = "次へ"
const INTERRUPT_LABEL = "中断"
const INTERRUPT_TITLE = "中断（⌘.）"
const WORK_SEND_TITLE = "⌘⏎ で送る（作業中は止めずに届く）· ⌘⇧⏎ で新しい依頼として送る"
const CHAT_SEND_TITLE = "⌘⏎ で送る"
const ANSWER_TITLE = "⌘⏎ で答える"
const SEND_HOLD_MS = 800

type TurnStatusInterrupt = {
  readonly kind: "interrupt"
  readonly label: string
  /** サーバと切れている間は押せず、`onInterrupt` も送らない。 */
  readonly disabled: boolean
  readonly title: string
  /** このボタンが中断に替わった直後で、押しても中断しない（`onInterrupt` そのものは止めない）。 */
  readonly holdingPress: boolean
  readonly onInterrupt: () => void
}

/**
 * 「新規」の席に出すもの。
 * `new-session` の `holdingPress` は中断を押して「新規」に戻った直後で、押しても新しいセッションを始めない。
 */
type TurnStatusSeat =
  | TurnStatusInterrupt
  | { readonly kind: "new-session"; readonly holdingPress: boolean }

/**
 * 円形のボタン。
 * `send` の `emphasis` は塗るか（`solid`）枠だけか（`quiet`）。答え待ちの質問のあいだは、自由入力の字があるときだけ塗る。
 */
type TurnStatusAction =
  | {
      readonly kind: "send"
      readonly label: string
      readonly emphasis: "solid" | "quiet"
      /**
       * サーバと切れている間と、会話が終わったあとは押せない。
       * 答え待ちの質問のあいだを除き、打った字が無い（空白だけを含む）あいだも押せない。
       */
      readonly disabled: boolean
      readonly title: string
      /** 中断を押して円が送信に替わった直後で、押しても送らない（キーボードの送信は止めない）。 */
      readonly holdingPress: boolean
    }
  | TurnStatusInterrupt

/**
 * 経過時間の行に添える API の知らせ（再試行中・利用上限・失敗の理由）。
 * `label` は行に出す短い字、`detail` は `title` で読ませる全文。
 * `tone` は枠と字の色（`warn` は続く・まだ使える、`ng` は止まった・使えない）。
 */
type TurnStatusNotice =
  | { readonly kind: "none" }
  | {
      readonly kind: "shown"
      readonly tone: "warn" | "ng"
      readonly label: string
      readonly detail: string
    }

/**
 * 経過時間の表示。仕事のときと、雑談でまだ依頼が無いあいだは出さない（`none`）。
 * `label` は進行中は「経過」、終わったあとは「所要」、失敗で終わったら「失敗」。
 * `text` は経過・所要。
 */
type TurnStatusElapsed =
  | { readonly kind: "none" }
  | { readonly kind: "shown"; readonly label: string; readonly text: string }

/** `<TurnStatus>` が画面に出す形。 */
export type TurnStatusModel = {
  readonly elapsed: TurnStatusElapsed
  readonly seat: TurnStatusSeat
  readonly action: TurnStatusAction
  readonly notice: TurnStatusNotice
}

/**
 * 保留の覚え。
 * `interruptible` は前の描画で中断のボタンを出したか、`interruptPressed` はいまの「中断」の間に中断を押したか。
 */
type SeatMemory = {
  readonly interruptible: boolean
  readonly interruptPressed: boolean
  readonly holding: boolean
}

export function useTurnStatus(): TurnStatusModel {
  const dispatch = useSession((session) => session.dispatch)
  // 質問に答えている間は、ターンが進行中でも中断を出さず、円を答えるボタンにする（SDK は答えを待って止まっているので、押す先は中断ではなく送信）。
  const inquiry = useInquiryAnswer()
  const connected = useSession((session) => session.connection === "open")
  const offlineTitle = useSession((session) =>
    session.connection === "refused" ? LINK_REFUSED_TITLE : LINK_LOST_TITLE,
  )
  const ended = useSession((session) => session.state.endedReason !== undefined)
  const drafted = useComposerDraft((state) => sendableText(state.draft.text) !== undefined)
  // 姿の `turn` は進み具合が変わったときだけ入れ替わるので、そのまま依存にしてよい。
  const turn = useSession((session) => session.state.turn)
  const apiTrouble = useSession((session) => session.state.apiTrouble)
  const rateLimit = useSession((session) => session.state.rateLimit)
  const chatMode = useSession((session) => session.state.chatMode)
  const backgroundTaskCount = useSession((session) => session.state.backgroundTasks.length)
  const now = useNowWhile(chatMode && isTurnCounting(turn, backgroundTaskCount))
  const firstPending = useSession((session) => session.state.pending[0])
  const interruptible = isTurnInterruptible(turn, firstPending)
  const hold = useSeatHold(interruptible)
  const interrupt = {
    kind: "interrupt",
    label: INTERRUPT_LABEL,
    disabled: !connected,
    title: connected ? INTERRUPT_TITLE : offlineTitle,
    holdingPress: hold.holding,
    onInterrupt: () => {
      if (!connected) {
        return
      }
      hold.markInterrupted()
      void dispatch.session.interrupt()
    },
  } as const satisfies TurnStatusInterrupt

  return {
    elapsed:
      chatMode && turn.kind !== "idle"
        ? {
            kind: "shown",
            label: turnElapsedLabel(turn, backgroundTaskCount),
            text: turnElapsedText(turn, backgroundTaskCount, now),
          }
        : { kind: "none" },
    seat:
      !chatMode && interruptible
        ? interrupt
        : { kind: "new-session", holdingPress: !chatMode && hold.holding },
    action:
      chatMode && interruptible
        ? interrupt
        : {
            kind: "send",
            label: inquiry.kind === "question" ? questionSendLabel(inquiry.last) : SEND_LABEL,
            emphasis: inquiry.kind === "question" && !drafted ? "quiet" : "solid",
            disabled: !connected || ended || (inquiry.kind !== "question" && !drafted),
            title: connected ? sendTitle(inquiry.kind === "question", chatMode) : offlineTitle,
            holdingPress: chatMode && hold.holding,
          },
    notice: turnStatusNotice({ turn, apiTrouble, rateLimit, chatMode, now }),
  }
}

/**
 * 中断のボタンを出すか（`interruptible`）が替わった描画から `SEND_HOLD_MS` のあいだ `holding` にする。
 * 出すようになったときは替わったわけを問わず、出さなくなったときは今の「中断」の間に `markInterrupted` が呼ばれていたときだけ。
 * マウントした描画の役は替わり目に数えない。
 * 替わり目は描画中に拾う（effect で拾うと保留の無い描画が1回コミットされ、その隙の押下が通る）。
 */
export function useSeatHold(interruptible: boolean): {
  readonly holding: boolean
  readonly markInterrupted: () => void
} {
  const [seat, setSeat] = useState<SeatMemory>({
    interruptible,
    interruptPressed: false,
    holding: false,
  })

  if (seat.interruptible !== interruptible) {
    setSeat({
      interruptible,
      interruptPressed: false,
      holding: interruptible || seat.interruptPressed,
    })
  }

  useExternalSync(() => {
    if (!seat.holding) {
      return
    }
    const heldInterruptible = seat.interruptible
    const timer = setTimeout(() => {
      setSeat((current) =>
        current.interruptible === heldInterruptible ? { ...current, holding: false } : current,
      )
    }, SEND_HOLD_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [seat.holding, seat.interruptible])

  return {
    holding: seat.holding,
    markInterrupted: () => {
      setSeat((current) => ({ ...current, interruptPressed: true }))
    },
  }
}

/**
 * 行に出す API の知らせ。強い順に1つだけ: 進行中の再試行 → 利用上限に達した → 失敗で終わったターンの理由。
 * 仕事のときは利用上限だけ（再試行中は進み具合のプログレスバー、失敗の理由はレポートの頭の失敗の表示が出す）。
 * 「利用上限が近い」は出さない（枠の残り具合はサイドバーのプラン使用量が出す）。
 * 利用上限に達した知らせは戻る時刻を過ぎても次の知らせが来るまで出し続ける（戻ったかどうかは tsukumo からは分からず、次に API を呼んだときの知らせで消える）。
 */
function turnStatusNotice(source: {
  readonly turn: TurnProgress
  readonly apiTrouble: ApiTrouble
  readonly rateLimit: RateLimit
  readonly chatMode: boolean
  readonly now: number
}): TurnStatusNotice {
  const { turn, apiTrouble, rateLimit, chatMode } = source
  if (chatMode && turn.kind === "running" && apiTrouble.kind === "retrying") {
    return { kind: "shown", tone: "warn", ...apiRetryNotice(apiTrouble) }
  }
  if (rateLimit.kind === "rejected") {
    return rateLimitNotice(rateLimit, source.now)
  }
  if (chatMode && turn.kind === "finished" && turn.ending.kind === "failed") {
    return {
      kind: "shown",
      tone: "ng",
      label: turnFailureLabel(turn.ending.failure),
      detail: turnFailureDetail(turn.ending.failure),
    }
  }
  return { kind: "none" }
}

function rateLimitNotice(
  rateLimit: Extract<RateLimit, { readonly kind: "rejected" }>,
  now: number,
): TurnStatusNotice {
  const resetText = rateLimitResetText(rateLimit, now)
  const state = `${rateLimitSubject(rateLimit.bucket)}に達した`
  return {
    kind: "shown",
    tone: "ng",
    label: resetText.kind === "known" ? `利用上限 ${resetText.text}まで` : "利用上限",
    detail: resetText.kind === "known" ? `${state}。${resetText.text}に戻る` : state,
  }
}

/**
 * 送るボタンの `title`。脇の話になりうるのは仕事のときに依頼を送るときだけなので、⌘⇧⏎ の案内もそのときだけ添える。
 */
function sendTitle(answering: boolean, chatMode: boolean): string {
  if (answering) {
    return ANSWER_TITLE
  }
  return chatMode ? CHAT_SEND_TITLE : WORK_SEND_TITLE
}

/** 答え待ちの質問があるときの送るボタンの字。最後の1問だけ「答える」で手前は「次へ」。 */
function questionSendLabel(lastQuestion: boolean): string {
  return lastQuestion ? ANSWER_LABEL : NEXT_LABEL
}
