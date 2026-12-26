// 狭い画面（760px 以下）の頭の2段目のロジック。1段目（名乗り・門・歯車）は広い画面の帯の部品がそのまま並ぶ。
//
// 仕事の会話の画面は、差し込まれた進み具合のプログレスバーと ≡ の1行（`work`）。過去のやり取りを見ているあいだだけ、プログレスバーの左に「‹ 会話へ」を置く。
// 雑談は、状態の語と経過・≡ の1行（`chat`）。
// ほかの画面は、「‹ 会話へ」・状態の語と経過・画面の名前・≡ の1行（`screen`）。

import { conversationMoment } from "../../../../../shared/session/conversation-moment.ts"
import { isTurnCounting, turnElapsedClock } from "../../../../../shared/session/turn-elapsed.ts"
import type { CurrentWorkState } from "../../../../features/current-work/current-work-state.ts"
import type { CurrentWork } from "../../../../features/current-work/use-current-work.ts"
import { useNowWhile } from "../../../../stores/clock.ts"
import { SCREEN_NAV_ITEMS, type Screen } from "../../../../stores/location-hash.ts"
import {
  readingLabelOf,
  readingSectionOf,
  useReadingSection,
} from "../../../../stores/reading-section.ts"
import { LATEST_CONVERSATION_HREF } from "../../../../stores/screen.tsx"
import { useSession } from "../../../../stores/session.ts"
import { useTurnSelection } from "../../../../stores/turn-selection.ts"

/** 状態の印。作業中と振り返り中は回る輪、ほかは「いまの作業」の札と同じ字。 */
type PhoneHeadMark = "spinner" | "○" | "●"

/** 状態の語と経過。 */
export type PhoneHeadShownStatus = {
  readonly kind: "shown"
  readonly state: CurrentWorkState
  readonly chatIdle: boolean
  readonly mark: PhoneHeadMark
  readonly wordLabel: string
  /** 「20:03」の形。数えていないときは空。 */
  readonly elapsedLabel: string
  /** 読んでいる節の「いま: <節>」。無いときは空。 */
  readonly readingLabel: string
}

/** 会話の画面でないときは、状態の語と経過を答え待ちのときだけ出す。 */
type PhoneHeadStatus = { readonly kind: "none" } | PhoneHeadShownStatus

/** 仕事の画面の「‹ 会話へ」。過去のやり取りを見ているあいだだけ出し、押すといちばん新しいやり取りへ戻る。 */
type PhoneHeadBack = { readonly kind: "none" } | { readonly kind: "shown"; readonly href: string }

export type PhoneHead =
  | {
      readonly kind: "work"
      readonly back: PhoneHeadBack
      /** 迎える場面（依頼を待つ局面）。プログレスバーが無いので、代わりに状態のピルを出す。 */
      readonly greeting: boolean
    }
  | { readonly kind: "chat"; readonly status: PhoneHeadShownStatus }
  | {
      readonly kind: "screen"
      /** 会話へ戻る口の行き先。 */
      readonly backHref: string
      readonly status: PhoneHeadStatus
      /** 太字の画面の名前。 */
      readonly title: string
    }

export type PhoneHeadSource = {
  readonly current: Screen
  readonly work: CurrentWork
  /** 会話の画面の href（ほかの画面の「‹ 会話へ」の行き先。見ているやり取りを運ぶ）。 */
  readonly conversationHref: string
}

export function usePhoneHead(source: PhoneHeadSource): PhoneHead {
  const turn = useSession((session) => session.state.turn)
  const backgroundTaskCount = useSession((session) => session.state.backgroundTasks.length)
  const chatMode = useSession((session) => session.state.chatMode)
  const greeting = useSession((session) => conversationMoment(session.state) === "greet")
  const { activeTurnId, newestTurnId } = useTurnSelection()
  const counting = isTurnCounting(turn, backgroundTaskCount)
  const now = useNowWhile(counting)
  const readingLabel = useReadingSection((state) => readingLabelOf(readingSectionOf(state)))
  const { work } = source

  if (source.current === "conversation" && !chatMode) {
    const viewingPast = activeTurnId !== undefined && activeTurnId !== newestTurnId
    return {
      kind: "work",
      back: viewingPast ? { kind: "shown", href: LATEST_CONVERSATION_HREF } : { kind: "none" },
      greeting,
    }
  }

  const status: PhoneHeadShownStatus = {
    kind: "shown",
    state: work.state,
    chatIdle: work.chatIdle,
    mark: work.state === "running" || work.state === "diary" ? "spinner" : work.mark,
    wordLabel: work.wordLabel,
    elapsedLabel: counting ? turnElapsedClock(turn, backgroundTaskCount, now) : "",
    readingLabel: source.current === "conversation" ? readingLabel : "",
  }

  if (source.current !== "conversation") {
    return {
      kind: "screen",
      backHref: source.conversationHref,
      status: work.state === "pending" ? status : { kind: "none" },
      title: screenLabelOf(source.current),
    }
  }

  return { kind: "chat", status }
}

function screenLabelOf(screen: Screen): string {
  return SCREEN_NAV_ITEMS.find((item) => item.screen === screen)?.label ?? ""
}
