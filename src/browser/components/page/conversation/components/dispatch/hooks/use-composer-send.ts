// `<Composer>` の送信。依頼か質問への答えかを読み分けて送り、送らなかったわけを帯の状態として持つ。

import { useState, type RefObject } from "react"

import {
  MAX_PROMPT_TEXT_LENGTH,
  type PromptRouting,
} from "../../../../../../../shared/contract/session.ts"
import type { PromptDocument } from "../../../../../../../shared/session-driver/prompt-document.ts"
import type { PromptImage } from "../../../../../../../shared/session-driver/prompt-image.ts"
import { useArchitectureMapSelection } from "../../../../../../features/architecture-map/architecture-map-selection.ts"
import {
  withMapBoxMention,
  type MapBoxBadgeValue,
} from "../../../../../../features/architecture-map/map-box-mention.ts"
import { useNewSessionReturn } from "../../../../../../stores/new-session-return.ts"
import { useSession } from "../../../../../../stores/session.ts"
import type { InquiryModel } from "../../../domain/inquiry-answer.ts"
import { sendablePastes, sendableText } from "../../../domain/sendable-text.ts"
import { isClearWithArgs } from "../../../domain/slash-clear.ts"
import { useAwaySeam } from "../../../stores/away-seam.ts"
import { EMPTY_DRAFT, useComposerDraft, type Draft } from "../../../stores/composer-draft.ts"
import { useFavorVisibility } from "../../../stores/favor-visibility.ts"
import { useNextStepCards } from "../../../stores/next-step-card-list.ts"
import type { ComposerBandState, SendHoldReason } from "../domain/composer-band.ts"
import type { ComposerSurface } from "../domain/composer-surface.ts"
import { isTouchPhone } from "./use-composer-focus.ts"

type UseComposerSendArgs = {
  readonly draft: Draft
  readonly inquiry: InquiryModel
  readonly chatMode: boolean
  /** ターンが進行中で、質問への答え待ちではない。 */
  readonly runningOutsideAnswer: boolean
  readonly mapBadge?: MapBoxBadgeValue
  readonly images: readonly PromptImage[]
  readonly documents: readonly PromptDocument[]
  readonly pastes: readonly string[]
  /** 届かなかった依頼の添付と貼り付けた文を戻す。 */
  readonly restorePromptAttachment: (
    images: readonly PromptImage[],
    documents: readonly PromptDocument[],
    pastes: readonly string[],
  ) => void
  readonly resetPromptAttachment: () => void
  readonly resetPastes: () => void
  readonly resetSuggestion: () => void
  readonly surfaceRef: RefObject<ComposerSurface | null>
  readonly keepDraft: (draft: Draft) => void
  readonly discardDraft: () => void
}

type ComposerSendModel = {
  /** いまの下書きを送らなかったわけ（帯に出す）。 */
  readonly held: Pick<ComposerBandState, "clearDropped" | "promptOverBy" | "sendDuringTurn">
  /** 送るキー。`newRequest` は Command+Shift+Enter。 */
  readonly onSendKey: (newRequest: boolean) => void
  readonly onSubmitButton: () => void
}

export function useComposerSend(args: UseComposerSendArgs): ComposerSendModel {
  const { draft, inquiry, mapBadge, surfaceRef } = args
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const connected = useSession((session) => session.connection === "open")
  const endedReason = useSession((session) => session.state.endedReason)
  const finishedTurnCount = useSession((session) => session.state.finishedTurnCount)
  const resetDraft = useComposerDraft((state) => state.resetDraft)
  const appendToDraft = useComposerDraft((state) => state.appendToDraft)
  // `/clear` の続きがあって送らなかった文。下書きがこの文のままのあいだだけ帯を出す。
  const [blockedClearText, setBlockedClearText] = useState<string | undefined>(undefined)
  const [sendDuringTurn, setSendDuringTurn] = useState<SendDuringTurn | undefined>(undefined)
  const [overLimitPrompt, setOverLimitPrompt] = useState<OverLimitPrompt>()
  const dismissFavor = useFavorVisibility((state) => state.dismiss)
  const dismissNextSteps = useNextStepCards((state) => state.dismiss)
  const dismissAwaySeam = useAwaySeam((state) => state.dismiss)
  const dismissReturnBand = useNewSessionReturn((state) => state.dismiss)
  const detachMapBadge = useArchitectureMapSelection((state) => state.detachBadge)
  const restoreMapBadge = useArchitectureMapSelection((state) => state.restoreBadge)

  const submit = (routing: PromptRouting): void => {
    if (!connected || endedReason !== undefined) {
      return
    }
    const sendable = sendableText(draft.text)
    if (sendable === undefined) {
      return
    }
    if (inquiry.kind === "question") {
      // 質問に答えている間は依頼として送らない（打った字はいま見ている1問の答えになる）。
      inquiry.onAnswerWithText(sendable)
      args.resetPastes()
    } else if (isClearWithArgs(sendable)) {
      setBlockedClearText(draft.text)
      return
    } else {
      const text = mapBadge === undefined ? sendable : withMapBoxMention(sendable, mapBadge)
      if (text.length > MAX_PROMPT_TEXT_LENGTH) {
        setOverLimitPrompt({ draft, overBy: text.length - MAX_PROMPT_TEXT_LENGTH })
        return
      }
      dismissFavor()
      dismissNextSteps()
      dismissAwaySeam()
      dismissReturnBand()
      void sendPrompt(text, routing)
      detachMapBadge()
      args.resetPromptAttachment()
    }
    clearAfterSend()
  }

  /** 依頼を送り、届かなかったら送った分を入力欄に戻す。 */
  const sendPrompt = async (text: string, routing: PromptRouting): Promise<void> => {
    const unsent = {
      draft,
      images: args.images,
      documents: args.documents,
      pastes: args.pastes,
      badge: mapBadge,
    }
    const pastes = sendablePastes(unsent.pastes, text)
    const result = await dispatchAwaited((client) =>
      client.session.prompt({
        text,
        images: unsent.images,
        documents: unsent.documents,
        routing,
        ...(pastes.length > 0 && { pastes }),
      }),
    )
    if (result.kind === "ok") {
      return
    }
    appendToDraft(unsent.draft.text)
    args.keepDraft(useComposerDraft.getState().draft)
    args.restorePromptAttachment(unsent.images, unsent.documents, unsent.pastes)
    if (unsent.badge !== undefined) {
      restoreMapBadge(unsent.badge)
    }
    surfaceRef.current?.focus()
  }

  const clearAfterSend = (): void => {
    resetDraft(EMPTY_DRAFT)
    args.discardDraft()
    args.resetSuggestion()
    if (isTouchPhone()) {
      surfaceRef.current?.blur()
    } else {
      surfaceRef.current?.focus()
    }
  }

  return {
    held: {
      clearDropped: blockedClearText === draft.text,
      promptOverBy: overLimitPrompt?.draft === draft ? overLimitPrompt.overBy : undefined,
      sendDuringTurn:
        args.runningOutsideAnswer &&
        sendDuringTurn?.draft === draft &&
        sendDuringTurn.finishedTurnCount === finishedTurnCount
          ? sendDuringTurn.reason
          : undefined,
    },
    onSendKey: (newRequest) => {
      const holdReason = sendHoldReasonOf(args.runningOutsideAnswer, args.chatMode, newRequest)
      if (holdReason === undefined) {
        submit(newRequest ? "new-request" : "aside-while-working")
      } else if (sendableText(draft.text) !== undefined) {
        setSendDuringTurn({ draft, finishedTurnCount, reason: holdReason })
      }
    },
    onSubmitButton: () => {
      if (args.runningOutsideAnswer && args.chatMode) {
        return
      }
      submit("aside-while-working")
    },
  }
}

/**
 * 進行中に送るキーで送らなかったときの下書きと、そのときのターンの終わった数と、保留した理由。
 * 下書きは参照で比べる（打ち直して同じ字に戻しても帯を戻さない）。
 */
type SendDuringTurn = {
  readonly draft: Draft
  readonly finishedTurnCount: number
  readonly reason: SendHoldReason
}

/**
 * 送るキーを保留する理由。保留しないなら undefined。
 * 保留するのはターンの進行中（質問への答え待ちを除く）の、雑談の送るキーと仕事の Command+Shift+Enter。
 */
function sendHoldReasonOf(
  runningOutsideAnswer: boolean,
  chatMode: boolean,
  newRequest: boolean,
): SendHoldReason | undefined {
  if (!runningOutsideAnswer) {
    return undefined
  }
  if (chatMode) {
    return "chat"
  }
  return newRequest ? "new-request" : undefined
}

/** 上限を超えて送らなかったときの下書き（参照で比べる）と、上限を超えた字数。 */
type OverLimitPrompt = { readonly draft: Draft; readonly overBy: number }
