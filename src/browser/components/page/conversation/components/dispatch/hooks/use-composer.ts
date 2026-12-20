// `<Composer>` のロジック。
// 下書き・質問の帯を持ち、送信とキーの読み替え（補完へ回すか・送信するか）を持つ（送信の Enter と補完のキーが同じ `keydown` を共有するため）。
//
// 入力欄の規則:
// - Enter は改行、Command+Enter で送信。IME の変換確定の Command+Enter は送らない（`isComposingKey`）
// - Command+Enter と送信ボタンはメインのターンが走っているかバックグラウンドタスクが残っていれば補足メッセージになる送り方で、Command+Shift+Enter はいつも新しい依頼として送る
//   （補足メッセージにするかを決めるのはサーバ。`docs/architecture/display.md`「補足メッセージ」）
// - ターンの進行中（質問への答え待ちを除く）は、仕事の Command+Enter だけを送り、仕事の Command+Shift+Enter と雑談の送るキーは保留して理由を帯で知らせる
// - 入力欄が空のときの ↑ は、待っているお伺い → 区画「次の一手」の先頭のカード → お願い の順に、最初にあるものの押せる所へフォーカスを移す（字があるときはカーソルの移動のまま。補完が開いているときは補完が先に受ける）
// - 送信後は入力欄を空にし、触る狭い画面（仮想キーボードが出うる）ではフォーカスを外し、それ以外ではフォーカスを残す
//   （`docs/architecture/screen-design/narrow-screen-stage-drawer-and-keyboard.md`「ソフトウェアキーボードが出たとき」）
// - 依頼が断られた・届く前に接続が切れたら、文面・画像・箱のバッジを入力欄に戻す（戻すまでに打った字・添えた画像・付けたバッジは上書きしない）
// - 上限（`MAX_PROMPT_TEXT_LENGTH`）を超える依頼は送らず、何も消さずに帯で知らせる
// - 打ちかけは入力が止まったら `localStorage` に保ち（セッションごと・直近10件）、再読み込み後に入力欄が空なら戻す。送信すると消す
//   （同じセッションのほかのタブで入力欄と同じ文が送られたときも消す）
// - `/` 補完は前方一致→部分一致、Tab / Enter は確定だけ（送信しない）。選択の上下移動は
//   矢印キーに加えて Ctrl+P（前へ）/ Ctrl+N（次へ）でも行える（Meta 併用は無視）
// - `@` 補完（git 管理下のファイルのパス）は同じキー操作で、確定すると `@<パス> ` が入る
// - 入力欄の下の `/` と `@` のボタンは、キャレットの位置にその1文字を打つのと同じ
//   （補完が開くかどうかは打ったときと同じ規則で決まる。`@` は前が空白でなければ空白を挟む）

import { useRef, useState, type RefObject } from "react"

import {
  MAX_PROMPT_TEXT_LENGTH,
  type PromptRouting,
} from "../../../../../../../shared/contract/session.ts"
import { FRAME_ERROR_REASON } from "../../../../../../../shared/frame-error-reason.ts"
import type { SessionId } from "../../../../../../../shared/session/session-id.ts"
import { useArchitectureMapSelection } from "../../../../../../features/architecture-map/architecture-map-selection.ts"
import {
  withMapBoxMention,
  type MapBoxBadgeValue,
} from "../../../../../../features/architecture-map/map-box-mention.ts"
import { useSessionSwitch } from "../../../../../../features/session-switcher/use-session-switch.ts"
import { useDebouncedCallback } from "../../../../../../hooks/use-debounced-callback.ts"
import { usePhoneWidth } from "../../../../../../hooks/use-phone-width.ts"
import { useInquiryJump } from "../../../../../../stores/inquiry-jump.ts"
import {
  startNewSession,
  useNewSessionReturn,
  useNewSessionReturnBand,
} from "../../../../../../stores/new-session-return.ts"
import { useRestartRefused, useSession, useTurnRunning } from "../../../../../../stores/session.ts"
import { markBidiControls } from "../../../../../../utils/bidi-control.ts"
import { isComposingKey } from "../../../../../../utils/composing-key.ts"
import { clearSessionDraft, saveSessionDraft } from "../../../domain/composer-draft-storage.ts"
import { sendableText } from "../../../domain/sendable-text.ts"
import { isClearWithArgs } from "../../../domain/slash-clear.ts"
import "../../../stores/composer-draft-session.ts"
import "../../../stores/composer-sign-ask.ts"
import { useAwaySeam } from "../../../stores/away-seam.ts"
import { EMPTY_DRAFT, useComposerDraft, type Draft } from "../../../stores/composer-draft.ts"
import {
  favorBandShown,
  favorWaiting,
  useFavorVisibility,
} from "../../../stores/favor-visibility.ts"
import {
  NEXT_STEP_CARD_BUTTON_SELECTOR,
  NEXT_STEP_CARDS_ID,
  nextStepCardsShown,
  useNextStepCards,
} from "../../../stores/next-step-card-list.ts"
import { useInquiryAnswer } from "../../hooks/use-inquiry-answer.ts"
import {
  composerBand,
  upwardTarget,
  type ComposerBand,
  type ComposerBandState,
  type SendHoldReason,
} from "../domain/composer-band.ts"
import { loadComposerMode, saveComposerMode, type ComposerMode } from "../domain/composer-mode.ts"
import type { ComposerKey, ComposerSurface } from "../domain/composer-surface.ts"
import {
  focusMainViewOnEscape,
  isTouchPhone,
  useComposerFocusTiming,
} from "./use-composer-focus.ts"
import { useFavorJump } from "./use-favor-jump.ts"
import { usePromptAttachment, type PromptAttachmentModel } from "./use-prompt-attachment.ts"
import {
  insertedTrigger,
  useSuggestion,
  type ActiveSuggestions,
  type CompletionTrigger,
} from "./use-suggestion.ts"

/**
 * `<Composer>` が画面に出す形。
 */
export type ComposerModel = {
  /** 入力欄の面（`<textarea>` かマークダウンエディタ）に渡すもの。 */
  readonly input: {
    /** 入力欄のサーフェス。確定・送信のあとにフォーカスを戻し（触る狭い画面の送信のあとは外し）、キャレットを置き直す。 */
    readonly surfaceRef: RefObject<ComposerSurface | null>
    readonly placeholder: string
    /** 入力欄の名前（読み上げに伝わる。プレースホルダは名前の代わりにならない）。 */
    readonly label: string
    readonly draft: Draft
    readonly onChange: (draft: Draft) => void
    /** 処理した（面の既定の振る舞いへ流さない）なら true。 */
    readonly onKeyDown: (event: ComposerKey) => boolean
  }
  readonly modeSwitch: {
    readonly mode: ComposerMode
    /** 面を `<textarea>` とマークダウンエディタの間で切り替える。下書きはそのまま引き継ぐ。 */
    readonly onToggle: () => void
  }
  readonly suggestion: {
    readonly suggestions: ActiveSuggestions
    /** 候補の中で選んでいる位置（候補の件数に収めたもの）。 */
    readonly selectedIndex: number
    readonly onSelect: (index: number) => void
  }
  /** 入力欄の頭の箱のバッジ。 */
  readonly mapBox: { readonly badge?: MapBoxBadgeValue; readonly onRemove: () => void }
  /** 添付まわりは `PromptAttachmentModel` のまま（`reset`・`restore`・`dismissDropNotice` は container の中だけで使うので外へは出さない）。 */
  readonly promptAttachment: Omit<PromptAttachmentModel, "reset" | "restore" | "dismissDropNotice">
  /** 質問の答え待ちのあいだ札があるときの知らせ（字の答えには添付が載らず、次の依頼まで入力欄に残る）。 */
  readonly attachmentHeldNotice?: string
  /** `<textarea>` の上の帯（質問に答えている間だけ出る）。 */
  readonly band: ComposerBand
  /** 質問に答えている間か（狭い画面だけ枠を `--state-warn` にする。送るボタンの字は広い画面でも変える）。 */
  readonly answering: boolean
  /** 狭い画面（760px 以下）か。殻を使わず、欄の下の1行に ＋・札・送る（止める）を置く。 */
  readonly phone: boolean
  readonly onSubmit: (event: { readonly preventDefault: () => void }) => void
  /** `/` / `@` のボタン。キャレットの位置にその文字を打ち、入力欄へフォーカスを戻す。 */
  readonly onInsertTrigger: (trigger: CompletionTrigger) => void
  /** 道具の行の「＋ 新規」。ターンの最中は塞ぎ、理由を `title` に持たせる。 */
  readonly newSession: {
    readonly disabled: boolean
    readonly title: string
    readonly onStart: () => void
  }
}

export function useComposer(): ComposerModel {
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const characterName = useSession((session) => session.state.character?.name)
  const markedName = characterName === undefined ? undefined : markBidiControls(characterName)
  const askerSubject = markedName === undefined ? "" : `${markedName} が`
  const requestSubject = markedName === undefined ? "" : `${markedName} への`
  const pendingActive = useSession((session) => session.state.pending.length > 0)
  const turnInProgress = useTurnRunning()
  const finishedTurnCount = useSession((session) => session.state.finishedTurnCount)
  const restartRefused = useRestartRefused()
  const connected = useSession((session) => session.connection === "open")
  const linkLost = useSession((session) => session.linkLost)
  const refused = useSession((session) => session.connection === "refused")
  const endedReason = useSession((session) => session.state.endedReason)
  const projectSettingsSkipped = useSession((session) => session.state.projectSettingsSkipped)
  const chatMode = useSession((session) => session.state.chatMode)
  // 答え待ちの質問があるあいだ、入力欄は「依頼を書く場所」ではなく選択肢以外の答えを書く場所になる。
  const inquiry = useInquiryAnswer()
  // 質問に答えている間はターンが進行中でも答えとして送れる（答えを待っているのは SDK のほう）。
  const runningOutsideAnswer = turnInProgress && inquiry.kind !== "question"
  const requestInquiryJump = useInquiryJump((state) => state.requestJump)
  const phone = usePhoneWidth()
  const slashCommands = useSession((session) => session.state.slashCommands)
  const commandDescriptions = useSession((session) => session.state.commandDescriptions)
  const draft = useComposerDraft((state) => state.draft)
  const typeDraft = useComposerDraft((state) => state.typeDraft)
  const replaceDraft = useComposerDraft((state) => state.replaceDraft)
  const resetDraft = useComposerDraft((state) => state.resetDraft)
  const appendToDraft = useComposerDraft((state) => state.appendToDraft)
  // `/clear` の続きがあって送らなかった文。下書きがこの文のままのあいだだけ帯を出す。
  const [blockedClearText, setBlockedClearText] = useState<string | undefined>(undefined)
  const [sendDuringTurn, setSendDuringTurn] = useState<SendDuringTurn | undefined>(undefined)
  const [overLimitPrompt, setOverLimitPrompt] = useState<OverLimitPrompt>()
  const jumpToFavor = useFavorJump()
  const favorShown = useFavorVisibility(favorBandShown)
  const favorIsWaiting = useFavorVisibility(favorWaiting)
  const dismissFavor = useFavorVisibility((state) => state.dismiss)
  const dismissNextSteps = useNextStepCards((state) => state.dismiss)
  const nextStepsShown = useNextStepCards(nextStepCardsShown)
  const dismissAwaySeam = useAwaySeam((state) => state.dismiss)
  const returnBand = useNewSessionReturnBand()
  const dismissReturnBand = useNewSessionReturn((state) => state.dismiss)
  const takeReturnBandFocus = useNewSessionReturn((state) => state.focusTaken)
  const sessionSwitch = useSessionSwitch([])
  const mapBadge = useArchitectureMapSelection((state) => state.badge)
  const detachMapBadge = useArchitectureMapSelection((state) => state.detachBadge)
  const restoreMapBadge = useArchitectureMapSelection((state) => state.restoreBadge)
  const surfaceRef = useRef<ComposerSurface | null>(null)
  const [mode, setMode] = useState<ComposerMode>(loadComposerMode)
  useComposerFocusTiming(surfaceRef)

  const sessionId = useSession((session) =>
    session.state.session.kind === "starting" ? undefined : session.state.session.sessionId,
  )
  const saveDraftLater = useDebouncedCallback((id: SessionId, stopped: Draft) => {
    saveSessionDraft(id, stopped)
  }, DRAFT_SAVE_DELAY_MS)

  const suggestion = useSuggestion({
    draft,
    pendingActive,
    slashCommands,
    commandDescriptions,
    onConfirmed: (confirmed) => {
      replaceDraft(confirmed)
      surfaceRef.current?.focus()
    },
  })
  const {
    reset: resetPromptAttachment,
    restore: restorePromptAttachment,
    dismissDropNotice,
    ...promptAttachment
  } = usePromptAttachment({
    focusSurface: () => {
      surfaceRef.current?.focus()
    },
  })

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
      resetPromptAttachment()
    }
    clearAfterSend()
  }

  /** 依頼を送り、届かなかったら送った分を入力欄に戻す。 */
  const sendPrompt = async (text: string, routing: PromptRouting): Promise<void> => {
    const unsent = {
      draft,
      images: promptAttachment.images,
      documents: promptAttachment.documents,
      badge: mapBadge,
    }
    const result = await dispatchAwaited((client) =>
      client.session.prompt({ text, images: unsent.images, documents: unsent.documents, routing }),
    )
    if (result.kind === "ok") {
      return
    }
    appendToDraft(unsent.draft.text)
    if (sessionId !== undefined) {
      saveDraftLater(sessionId, useComposerDraft.getState().draft)
    }
    restorePromptAttachment(unsent.images, unsent.documents)
    if (unsent.badge !== undefined) {
      restoreMapBadge(unsent.badge)
    }
    surfaceRef.current?.focus()
  }

  const clearAfterSend = (): void => {
    resetDraft(EMPTY_DRAFT)
    if (sessionId !== undefined) {
      saveDraftLater(sessionId, EMPTY_DRAFT)
      clearSessionDraft(sessionId)
    }
    suggestion.reset()
    if (isTouchPhone()) {
      surfaceRef.current?.blur()
    } else {
      surfaceRef.current?.focus()
    }
  }

  const insertTrigger = (trigger: CompletionTrigger): void => {
    // ボタンを押した時点で入力欄のフォーカスは外れているが、選択の位置は残っている。
    // 打っていない間にキャレットを動かしただけでは下書きの `caret` は追いつかないので、入力欄から読めるならそちらを使う。
    replaceDraft(insertedTrigger(draft, surfaceRef.current?.caret() ?? draft.caret, trigger))
    suggestion.reset()
    surfaceRef.current?.focus()
  }

  const bandState: ComposerBandState = {
    linkLost,
    refused,
    pageHostname: window.location.hostname,
    endedReason,
    newSessionReturn:
      returnBand.kind === "shown"
        ? { exchangeCount: returnBand.exchangeCount, focus: returnBand.focus }
        : undefined,
    clearDropped: blockedClearText === draft.text,
    promptOverBy: overLimitPrompt?.draft === draft ? overLimitPrompt.overBy : undefined,
    sendDuringTurn:
      runningOutsideAnswer &&
      sendDuringTurn?.draft === draft &&
      sendDuringTurn.finishedTurnCount === finishedTurnCount
        ? sendDuringTurn.reason
        : undefined,
    phone,
    inquiry: inquiry.kind,
    askerSubject,
    favorShown,
    favorWaiting: favorIsWaiting,
    nextStepsShown,
    projectSettingsSkipped,
  }

  return {
    input: {
      surfaceRef,
      placeholder:
        inquiry.kind === "question"
          ? answerPlaceholder(phone)
          : composerPlaceholder(requestSubject, runningOutsideAnswer && !chatMode),
      label: inquiry.kind === "question" ? ANSWER_LABEL : REQUEST_LABEL,
      draft,
      onChange: (changed) => {
        typeDraft(changed)
        if (sessionId !== undefined) {
          saveDraftLater(sessionId, changed)
        }
        suggestion.reset()
        dismissDropNotice()
      },
      onKeyDown: (event) => {
        const composing = isComposingKey(event)

        if (!composing && suggestion.onKeyDown(event)) {
          return true
        }

        if (!composing && focusMainViewOnEscape(event)) {
          return true
        }

        if (isPlainArrowUp(event, composing) && draft.text === "") {
          const target = upwardTarget(bandState)
          if (target !== "none") {
            event.preventDefault()
            if (target === "inquiry") {
              requestInquiryJump({ focus: true })
            } else if (target === "next-steps") {
              focusNextStepCards()
            } else {
              jumpToFavor()
            }
            return true
          }
        }

        if (event.key !== "Enter" || composing || !event.metaKey) {
          return false
        }
        event.preventDefault()
        const holdReason = sendHoldReasonOf(runningOutsideAnswer, chatMode, event.shiftKey)
        if (holdReason === undefined) {
          submit(event.shiftKey ? "new-request" : "aside-while-working")
        } else if (sendableText(draft.text) !== undefined) {
          setSendDuringTurn({ draft, finishedTurnCount, reason: holdReason })
        }
        return true
      },
    },
    modeSwitch: {
      mode,
      onToggle: () => {
        // 打たずに動かしたキャレットは下書きに入っていないので、いまの面から読んで次の面へ渡す。
        typeDraft({ text: draft.text, caret: surfaceRef.current?.caret() ?? draft.caret })
        const next = mode === "plain" ? "markdown" : "plain"
        setMode(next)
        saveComposerMode(next)
      },
    },
    suggestion: {
      suggestions: suggestion.suggestions,
      selectedIndex: suggestion.selectedIndex,
      onSelect: suggestion.onSelect,
    },
    mapBox: { badge: mapBadge, onRemove: detachMapBadge },
    promptAttachment,
    attachmentHeldNotice:
      inquiry.kind === "question" &&
      promptAttachment.images.length + promptAttachment.documents.length > 0
        ? ATTACHMENT_HELD_NOTICE
        : undefined,
    band: composerBand(bandState, {
      onRestart: () => {
        startNewSession({ focusBand: false })
      },
      onNewSessionReturn: () => {
        if (returnBand.kind === "shown") {
          sessionSwitch.switchSession(returnBand.from, dismissReturnBand)
        }
      },
      onNewSessionReturnFocused: takeReturnBandFocus,
      onInquiryJump: () => requestInquiryJump({ focus: true }),
      onFavorJump: jumpToFavor,
    }),
    answering: inquiry.kind === "question",
    phone,
    onSubmit: (event) => {
      event.preventDefault()
      if (runningOutsideAnswer) {
        return
      }
      submit("aside-while-working")
    },
    onInsertTrigger: insertTrigger,
    newSession: {
      disabled: restartRefused,
      title: restartRefused ? FRAME_ERROR_REASON.sessionSwitchDuringTurn : NEW_SESSION_LABEL,
      onStart: () => {
        startNewSession({ focusBand: true })
      },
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

const DRAFT_SAVE_DELAY_MS = 1000

export const NEW_SESSION_LABEL = "新しいセッションを始める"

const ATTACHMENT_HELD_NOTICE = "添付は答えと一緒に渡せません（次の依頼に添えて送ります）"

const ANSWER_PLACEHOLDER = "選択肢以外の答えを書く…"
const PHONE_ANSWER_PLACEHOLDER = "答えを書くか、上で選ぶ"

function answerPlaceholder(phone: boolean): string {
  return phone ? PHONE_ANSWER_PLACEHOLDER : ANSWER_PLACEHOLDER
}

const REQUEST_LABEL = "依頼を書く"
const ANSWER_LABEL = "質問への答えを書く"

const ASIDE_PLACEHOLDER = "補足を書く（作業は止めずに届く）"

/**
 * 入力欄のプレースホルダ。仕事のターンの進行中は補足メッセージを書く欄として案内する。
 * 依頼先はキャラクターなので、`character.name` から組み立てる。
 * キャラクターがまだ届いていない・名前が無いときは、名前を使わずに依頼を書く操作だけを伝える（`"claude"` へ戻さない）。
 */
function composerPlaceholder(subject: string, working: boolean): string {
  return working ? ASIDE_PLACEHOLDER : `${subject}依頼を書く`
}

function isPlainArrowUp(event: ComposerKey, composing: boolean): boolean {
  return (
    event.key === "ArrowUp" && !composing && !event.metaKey && !event.ctrlKey && !event.shiftKey
  )
}

/**
 * 流れの末尾の区画「次の一手」を見える範囲へ寄せ、先頭のカードのボタンへフォーカスを移す。
 * 区画が描かれていなければ何もしない。既に見えていればスクロールしない。
 */
function focusNextStepCards(): void {
  const section = document.getElementById(NEXT_STEP_CARDS_ID)
  if (section === null) {
    return
  }
  section.scrollIntoView({ block: "nearest" })
  section.querySelector<HTMLElement>(NEXT_STEP_CARD_BUTTON_SELECTOR)?.focus({ preventScroll: true })
}
