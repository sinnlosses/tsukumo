// 入力欄の上の帯をどれにするかと、空の入力欄の ↑ で移る先を、入力欄の状態から決める。

import { MAX_PROMPT_TEXT_LENGTH } from "../../../../../../../shared/contract/session.ts"
import { BIND_HOST } from "../../../../../../../shared/view-server/bind-host.ts"

/**
 * `<textarea>` の上の帯。接続が切れているあいだ・会話が終わったあと・新しいセッションでまだ依頼を送っていないあいだ・`/clear` に続く文を止めたあと・上限を超える依頼を止めたあと・進行中に送るキーで送らなかったあと・答え待ち（お伺い）があるあいだ・見えていないお願いがあるあいだ・プロジェクトの設定を読まずに起きた代のあいだだけ出す（この順に先）。
 * 戻る帯は狭い画面でも出す。プロジェクトの設定を読まなかった知らせは、狭い画面でもほかの帯が無ければ出す。
 * 答えはメインビューのお伺いのカードで選ぶ（質問ならここに書いて送ってもよい）。
 * `onJump` は「選択肢へ」の口で、お伺いのカードの最初の選択肢へフォーカスを移す。
 */
export type ComposerBand =
  | { readonly kind: "none" }
  | { readonly kind: "inquiry"; readonly text: string; readonly onJump: () => void }
  | {
      readonly kind: "favor"
      readonly text: string
      /** お願いの欄を見える範囲へ送る。 */
      readonly onJump: () => void
    }
  | { readonly kind: "disconnected"; readonly text: string }
  | { readonly kind: "clear-dropped"; readonly text: string }
  | { readonly kind: "prompt-too-long"; readonly text: string }
  | { readonly kind: "send-during-turn"; readonly text: string }
  | { readonly kind: "ended"; readonly text: string; readonly onRestart: () => void }
  | {
      readonly kind: "new-session-return"
      readonly text: string
      /** 前のセッションへ切り替える。 */
      readonly onReturn: () => void
      /** 描いたときに口へフォーカスを移すか。移したら `onFocusTaken` を呼ぶ。 */
      readonly focus: boolean
      readonly onFocusTaken: () => void
    }
  | { readonly kind: "project-settings-skipped"; readonly text: string }

/**
 * ターンの進行中に送るキーを保留した理由。
 * `new-request` は仕事の ⌘⇧⏎（⌘⏎ なら補足メッセージとして届く）、`chat` は雑談の ⌘⏎・⌘⇧⏎。
 */
export type SendHoldReason = "new-request" | "chat"

/** 帯と ↑ の移る先を決める入力欄の状態。 */
export type ComposerBandState = {
  readonly linkLost: boolean
  /** サーバが照合で断ったと確かめたか（トークンが無い・古い URL）。繋ぎ直さないので、切れているだけの帯とは文を分ける。 */
  readonly refused: boolean
  /** ページを開いたホスト名。{@link BIND_HOST} と違うと、サーバは Origin の不一致で接続を断る。 */
  readonly pageHostname: string
  readonly endedReason?: string
  /** 新しいセッションを始めて依頼をまだ送っていないあいだの、前のセッションのやり取りの件数と、口へフォーカスを移すか。 */
  readonly newSessionReturn?: { readonly exchangeCount: number; readonly focus: boolean }
  /** `/clear` の続きがあって送らなかった文が、いまの下書きのままか。 */
  readonly clearDropped: boolean
  /** 上限を超えて送らなかった依頼が、いまの下書きのままなら、上限を超えた字数。 */
  readonly promptOverBy?: number
  /** ターンの進行中に送るキーで送らなかった下書きが、そのターンのまま残っているなら、保留した理由。 */
  readonly sendDuringTurn?: SendHoldReason
  readonly phone: boolean
  readonly inquiry: "none" | "permission" | "denial" | "question"
  /** お伺いの帯の文言で、誰が聞いているかを言う主語（名前が無いパックでは空）。 */
  readonly askerSubject: string
  readonly favorShown: boolean
  readonly favorWaiting: boolean
  /** 流れに区画「次の一手」が出ているか。 */
  readonly nextStepsShown: boolean
  /** いまの代が、作業ディレクトリを Claude Code が信頼していないためにプロジェクトの設定を読まずに起きたか。 */
  readonly projectSettingsSkipped: boolean
}

/** 帯の口が押されたときに呼ぶもの。 */
export type ComposerBandActions = {
  readonly onRestart: () => void
  readonly onNewSessionReturn: () => void
  readonly onNewSessionReturnFocused: () => void
  readonly onInquiryJump: () => void
  readonly onFavorJump: () => void
}

export function composerBand(state: ComposerBandState, actions: ComposerBandActions): ComposerBand {
  if (state.linkLost) {
    if (state.pageHostname !== BIND_HOST) {
      return { kind: "disconnected", text: foreignHostBandText(state.pageHostname) }
    }
    return {
      kind: "disconnected",
      text: state.refused ? REFUSED_BAND_TEXT : DISCONNECTED_BAND_TEXT,
    }
  }
  if (state.endedReason !== undefined) {
    return {
      kind: "ended",
      text: `会話が終了しました（理由: ${state.endedReason}）。新しく始めると、また頼めます`,
      onRestart: actions.onRestart,
    }
  }
  if (state.newSessionReturn !== undefined) {
    return {
      kind: "new-session-return",
      text: `新しいセッションを始めた（前のやり取り ${state.newSessionReturn.exchangeCount} 件はセッションに残る）`,
      onReturn: actions.onNewSessionReturn,
      focus: state.newSessionReturn.focus,
      onFocusTaken: actions.onNewSessionReturnFocused,
    }
  }
  if (state.inquiry !== "question" && state.clearDropped) {
    return { kind: "clear-dropped", text: CLEAR_DROPPED_BAND_TEXT }
  }
  if (state.inquiry !== "question" && state.promptOverBy !== undefined) {
    return { kind: "prompt-too-long", text: promptTooLongBandText(state.promptOverBy) }
  }
  if (state.sendDuringTurn !== undefined) {
    return { kind: "send-during-turn", text: SEND_DURING_TURN_BAND_TEXT[state.sendDuringTurn] }
  }
  if (state.phone) {
    return projectSettingsBand(state.projectSettingsSkipped)
  }
  if (state.inquiry !== "none") {
    return {
      kind: "inquiry",
      text: inquiryBandText(state.inquiry, state.askerSubject),
      onJump: actions.onInquiryJump,
    }
  }
  if (state.favorShown) {
    return { kind: "favor", text: FAVOR_BAND_TEXT, onJump: actions.onFavorJump }
  }
  return projectSettingsBand(state.projectSettingsSkipped)
}

/**
 * 入力欄が空のときの ↑ で移る先。お伺い → 区画「次の一手」の先頭のカード → お願い の順に、最初にあるもの。
 * つながりが切れている・会話が終わった・狭い画面では持たない。
 */
export function upwardTarget(
  state: ComposerBandState,
): "inquiry" | "next-steps" | "favor" | "none" {
  if (state.linkLost || state.endedReason !== undefined || state.phone) {
    return "none"
  }
  if (state.inquiry !== "none") {
    return "inquiry"
  }
  if (state.nextStepsShown) {
    return "next-steps"
  }
  return state.favorWaiting ? "favor" : "none"
}

const DISCONNECTED_BAND_TEXT =
  "サーバとつながっていません。送れず、下書きは残してあります。サーバを起こし直したなら、このページは読み込み直しても戻らないので、起動時に開いたタブを使うか、ターミナルに出た URL で開き直してください"

const REFUSED_BAND_TEXT =
  "この URL では開けません。起動したときに開いたタブか、ターミナルに出た URL で開き直してください"

const CLEAR_DROPPED_BAND_TEXT =
  "/clear のあとの文は捨てられるので、送っていません。/clear だけを送り、続きを書き直してください"

const SEND_DURING_TURN_BAND_TEXT = {
  "new-request": "進行中は新しい依頼を送れません（⌘⏎ なら作業を止めずに届きます）",
  chat: "進行中は送れません（中断してから送ってください）",
} as const satisfies Record<SendHoldReason, string>

const FAVOR_BAND_TEXT = "お願いが1件あります"

const PROJECT_SETTINGS_SKIPPED_BAND_TEXT =
  "このフォルダは Claude Code で信頼の確認が済んでいないため、プロジェクトの設定（.claude/ の settings.json・settings.local.json のフックと許可の規則、CLAUDE.md、スキル・サブエージェント・コマンド）を読まずに起動しました。読み込むには、このフォルダで claude を起動して信頼すると答えてから「新規」で始め直してください"

function foreignHostBandText(pageHostname: string): string {
  return `サーバとつながっていません。${pageHostname} で開いたページからの接続は、サーバが断ります。起動時にターミナルに出た ${BIND_HOST} の URL で開き直してください`
}

function promptTooLongBandText(overBy: number): string {
  return `依頼が長すぎて送っていません。上限は ${MAX_PROMPT_TEXT_LENGTH.toLocaleString("en-US")} 字で、${overBy.toLocaleString("en-US")} 字超えています`
}

/** `<textarea>` の上の帯の文言。誰が聞いているかを名前で言い、名前が無いパックでは名前を使わずに書く。 */
function inquiryBandText(kind: "permission" | "denial" | "question", subject: string): string {
  switch (kind) {
    case "question":
      return `${subject}質問しています。選択肢から選ぶか、ここに書いて答えられます`
    case "permission":
      return `↓ ${subject}実行の許可を待っています`
    case "denial":
      return "↓ 自動判定が止めた操作があります"
  }
}

/** ほかの帯が無いときの帯。プロジェクトの設定を読まずに起きた代なら、その知らせ。 */
function projectSettingsBand(skipped: boolean): ComposerBand {
  return skipped
    ? { kind: "project-settings-skipped", text: PROJECT_SETTINGS_SKIPPED_BAND_TEXT }
    : { kind: "none" }
}
