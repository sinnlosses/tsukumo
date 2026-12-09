// 切り替え先として選べるセッション1件。
// 中身は SDK の一覧から読めるもの（目印・セッションのID・最終更新時刻・始まった時刻・見出し）と、tsukumo の保存先にあるピンだけ。
// transcript を読まないと出せないもの（依頼の数・要約）は `SessionDigest` の側。
// `heading` は SDK 自身が作った表示用の題で、`127.0.0.1` のページに出すだけ（ログ・ファイル・外部へは出さない）。

import { clipText } from "../utils/clip-text.ts"
import type { SessionId } from "./session-id.ts"

/**
 * 画面に並べる切り替え先の上限。
 * 同じリポジトリで作業を続けるほど印の付いたセッションは際限なく増える（実測: このリポジトリで120件）ので、新しいほうから切って渡す。
 * 一覧は切り替え画面の中で転がるので、値は画面の高さではなく遡りたい件数で決める。
 */
export const MAX_SESSION_CHOICES = 20

/**
 * tsukumo が題を付けるとき（`decideSessionTitle`）に切り詰める文字数。
 * モデルに指示する長さ（`REPORT_FIELD_DESCRIPTIONS` の `title`）と、利用者が付ける題の上限（{@link userSessionTitle}）も同じ値を指す。
 */
export const MAX_SESSION_HEADING_LENGTH = 24

/** 作業ツリーごとのピンの上限。札の高さの中で「今日」の行を押し出さない数。 */
const MAX_SESSION_PINS = 5

/** 切り替え先のセッション1件。claude 自身の transcript の一覧から、印を読んで作る。 */
export type SessionChoice = {
  /**
   * 目印（印を付けた tsukumo のビューのポート番号）。行の見分けには使わない（見分けるのは {@link SessionChoice.worktree} の側）。
   * 昔の印（目印の無いもの・1文字の `A` / `B` …）はポートへ戻してある（`readSessionMark`）。
   */
  readonly viewPort: number
  /** claude 側のセッションのID（続きから始めるときに `resume` へ渡す値）。 */
  readonly sessionId: SessionId
  /** transcript の最終更新時刻（エポックミリ秒）。新しい順に並んで届く。 */
  readonly lastModified: number
  /**
   * 始まった時刻（エポックミリ秒。SDK の `createdAt`＝transcript の最初の行の時刻）。
   * SDK が出さなかったときは {@link SessionChoice.lastModified} に畳む。
   */
  readonly startedAt: number
  /**
   * 行の見出し（SDK の `summary`。`customTitle` → 自動要約 → 最初の依頼、の順に決まる）。
   * 外来の値なので境界で検証し、文字列でない・空なら無いものとして畳む。
   */
  readonly heading?: string
  /**
   * 作業ツリーの名前（SDK の `cwd` の末尾のディレクトリ名。`cwd` が無ければ `gitBranch`）。
   * 外来の値なので境界で検証し、どちらも取れない行は一覧に載せない。
   */
  readonly worktree: string
  /** この tsukumo を起こした作業ディレクトリと、SDK の `cwd` が同じか。 */
  readonly inCurrentWorktree: boolean
  /** 利用者が挿したピン。挿していない行には無い。 */
  readonly pin?: SessionPin
}

export type SessionPin = {
  /** 挿した時刻（エポックミリ秒）。 */
  readonly pinnedAt: number
  /**
   * Claude Code が transcript を消す見込みの時刻（最終更新 + `cleanupPeriodDays` 日）。
   * 表示だけに使い、ピンを消すかどうかは transcript があるかで決める。
   */
  readonly expiresAt: number
}

/** ピンを挿せない理由。一覧に無いセッション（`unlisted`）か、いまの作業ツリーのピンが上限に達している（`full`）。 */
export type SessionPinRefusal = "unlisted" | "full"

/**
 * 一覧 `choices` の中のセッションにピンを挿せる（`pinnable`）か、挿せない理由。
 * すでにピンの行は上限に達していても挿せる（挿し直しても変わらない）。
 * 数えるのは `inCurrentWorktree` のピンの行だけ。
 */
export function sessionPinAvailability(
  choices: readonly SessionChoice[],
  sessionId: SessionId,
): "pinnable" | SessionPinRefusal {
  const target = choices.find((choice) => choice.sessionId === sessionId)
  if (target === undefined) {
    return "unlisted"
  }
  if (target.pin !== undefined) {
    return "pinnable"
  }
  const pinned = choices.filter((choice) => choice.inCurrentWorktree && choice.pin !== undefined)
  return pinned.length >= MAX_SESSION_PINS ? "full" : "pinnable"
}

export type UserSessionTitle =
  | { readonly kind: "valid"; readonly title: string }
  | { readonly kind: "invalid" }

/**
 * 利用者が打った題を、前後の空白を落として検査する。
 * 空・改行入り・{@link MAX_SESSION_HEADING_LENGTH} を超えるもの（コードポイントで数える）は `invalid`。
 */
export function userSessionTitle(raw: string): UserSessionTitle {
  const title = raw.trim()
  if (title === "" || /[\r\n]/u.test(title)) {
    return { kind: "invalid" }
  }
  return clipText(title, MAX_SESSION_HEADING_LENGTH).omittedLength > 0
    ? { kind: "invalid" }
    : { kind: "valid", title }
}
