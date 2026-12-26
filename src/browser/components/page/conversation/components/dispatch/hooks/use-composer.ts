// `<Composer>` のロジック。
// 送信・下書き・帯・↑ のフックを組み立て、キーの読み替え（補完へ回すか・送信するか）を持つ（送信の Enter と補完のキーが同じ `keydown` を共有するため）。
//
// 入力欄の規則:
// - Enter は改行、Command+Enter で送信。IME の変換確定の Command+Enter は送らない（`isComposingKey`）
// - Command+Enter と送信ボタンはメインのターンが走っているかバックグラウンドタスクが残っていれば補足メッセージになる送り方で、Command+Shift+Enter はいつも新しい依頼として送る
//   （補足メッセージにするかを決めるのはサーバ。`docs/architecture/display.md`「補足メッセージ」）
// - ターンの進行中（質問への答え待ちを除く）は、仕事の Command+Enter と送信ボタンだけを送り、仕事の Command+Shift+Enter と雑談の送るキーは保留して理由を帯で知らせる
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

import { FRAME_ERROR_REASON } from "../../../../../../../shared/frame-error-reason.ts"
import { useArchitectureMapSelection } from "../../../../../../features/architecture-map/architecture-map-selection.ts"
import type { MapBoxBadgeValue } from "../../../../../../features/architecture-map/map-box-mention.ts"
import { usePhoneWidth } from "../../../../../../hooks/use-phone-width.ts"
import { startNewSession } from "../../../../../../stores/new-session-return.ts"
import { useRestartRefused, useSession, useTurnRunning } from "../../../../../../stores/session.ts"
import { markBidiControls } from "../../../../../../utils/bidi-control.ts"
import { isComposingKey } from "../../../../../../utils/composing-key.ts"
import "../../../stores/composer-draft-session.ts"
import "../../../stores/composer-sign-ask.ts"
import { useComposerDraft, type Draft } from "../../../stores/composer-draft.ts"
import { useInquiryAnswer } from "../../hooks/use-inquiry-answer.ts"
import type { ComposerBand } from "../domain/composer-band.ts"
import { loadComposerMode, saveComposerMode, type ComposerMode } from "../domain/composer-mode.ts"
import {
  answerPlaceholder,
  composerLabel,
  composerPlaceholder,
} from "../domain/composer-placeholder.ts"
import type { ComposerKey, ComposerSurface } from "../domain/composer-surface.ts"
import { useComposerBand } from "./use-composer-band.ts"
import { useComposerDraftEditing } from "./use-composer-draft.ts"
import { focusMainViewOnEscape, useComposerFocusTiming } from "./use-composer-focus.ts"
import { useComposerSend } from "./use-composer-send.ts"
import { useComposerUpward } from "./use-composer-upward.ts"
import { useDraftLine } from "./use-draft-line.ts"
import { usePromptAttachment, type PromptAttachmentModel } from "./use-prompt-attachment.ts"
import { useSuggestion, type ActiveSuggestions, type CompletionTrigger } from "./use-suggestion.ts"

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
  /** 添付まわりは `PromptAttachmentModel` のまま（貼り付けた文と、手放す・戻す・知らせを消す操作は container の中だけで使うので外へは出さない）。 */
  readonly promptAttachment: Omit<
    PromptAttachmentModel,
    "pastes" | "reset" | "resetPastes" | "restore" | "dismissDropNotice"
  >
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
  const characterName = useSession((session) => session.state.character?.name)
  const markedName = characterName === undefined ? undefined : markBidiControls(characterName)
  const pendingActive = useSession((session) => session.state.pending.length > 0)
  const turnInProgress = useTurnRunning()
  const restartRefused = useRestartRefused()
  const chatMode = useSession((session) => session.state.chatMode)
  // 答え待ちの質問があるあいだ、入力欄は「依頼を書く場所」ではなく選択肢以外の答えを書く場所になる。
  const inquiry = useInquiryAnswer()
  // 質問に答えている間はターンが進行中でも答えとして送れる（答えを待っているのは SDK のほう）。
  const runningOutsideAnswer = turnInProgress && inquiry.kind !== "question"
  const phone = usePhoneWidth()
  const slashCommands = useSession((session) => session.state.slashCommands)
  const commandDescriptions = useSession((session) => session.state.commandDescriptions)
  const draft = useComposerDraft((state) => state.draft)
  const typeDraft = useComposerDraft((state) => state.typeDraft)
  const replaceDraft = useComposerDraft((state) => state.replaceDraft)
  const mapBadge = useArchitectureMapSelection((state) => state.badge)
  const detachMapBadge = useArchitectureMapSelection((state) => state.detachBadge)
  const surfaceRef = useRef<ComposerSurface | null>(null)
  const [mode, setMode] = useState<ComposerMode>(loadComposerMode)
  useComposerFocusTiming(surfaceRef)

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
    pastes,
    reset: resetPromptAttachment,
    resetPastes,
    restore: restorePromptAttachment,
    dismissDropNotice,
    ...promptAttachment
  } = usePromptAttachment({
    focusSurface: () => {
      surfaceRef.current?.focus()
    },
  })

  const editing = useComposerDraftEditing({
    surfaceRef,
    resetSuggestion: suggestion.reset,
    dismissDropNotice,
  })
  useDraftLine(editing.keepDraft)
  const send = useComposerSend({
    draft,
    inquiry,
    chatMode,
    runningOutsideAnswer,
    mapBadge,
    images: promptAttachment.images,
    documents: promptAttachment.documents,
    pastes,
    restorePromptAttachment,
    resetPromptAttachment,
    resetPastes,
    resetSuggestion: suggestion.reset,
    surfaceRef,
    keepDraft: editing.keepDraft,
    discardDraft: editing.discardDraft,
  })

  const { band, bandState } = useComposerBand({
    held: send.held,
    inquiry: inquiry.kind,
    phone,
    characterName: markedName,
  })
  const onArrowUp = useComposerUpward({ draftText: draft.text, bandState })

  return {
    input: {
      surfaceRef,
      placeholder:
        inquiry.kind === "question"
          ? answerPlaceholder(phone)
          : composerPlaceholder(markedName, chatMode, runningOutsideAnswer),
      label: composerLabel(inquiry.kind === "question", chatMode),
      draft,
      onChange: editing.onChange,
      onKeyDown: (event) => {
        const composing = isComposingKey(event)

        if (!composing && suggestion.onKeyDown(event)) {
          return true
        }

        if (!composing && focusMainViewOnEscape(event)) {
          return true
        }

        if (onArrowUp(event, composing)) {
          return true
        }

        if (event.key !== "Enter" || composing || !event.metaKey) {
          return false
        }
        event.preventDefault()
        send.onSendKey(event.shiftKey)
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
    band,
    answering: inquiry.kind === "question",
    phone,
    onSubmit: (event) => {
      event.preventDefault()
      send.onSubmitButton()
    },
    onInsertTrigger: editing.onInsertTrigger,
    newSession: {
      disabled: restartRefused,
      title: restartRefused ? FRAME_ERROR_REASON.sessionSwitchDuringTurn : NEW_SESSION_LABEL,
      onStart: () => {
        startNewSession({ focusBand: true })
      },
    },
  }
}

export const NEW_SESSION_LABEL = "新しいセッションを始める"

const ATTACHMENT_HELD_NOTICE = "添付は答えと一緒に渡せません（次の依頼に添えて送ります）"
