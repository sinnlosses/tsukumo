// 格子のページが開いているかを、読み込みと別れの合図と時の経過から畳む。
// ホストに問うた格子のタブの有無は、別の見張りとして畳む。

import type { ViewPresence } from "../../src/server/host/core/host.ts"

/** 隠れていた時間がこれを超えたページの別れは数えない。ホストが裏のページを止めたときの合図で閉じないため。 */
const LEAVE_HIDDEN_LIMIT_MS = 1_000

/** 別れから閉じたとみなすまでの猶予。このあいだに次の読み込みが来れば再読み込み。 */
const LEAVE_GRACE_MS = 5_000

/** 格子のタブが無いという答えがこの回数続いたら閉じたとみなす。 */
const VIEW_MISSED_LIMIT = 2

/** `latestLoad` は最後に返したページの読み込みの番号（1 から数え、0 はまだ1度も返していない）。 */
export type GridPresence = {
  readonly latestLoad: number
  readonly leftAt?: number
}

export type GridPageEvent =
  | { readonly kind: "loaded" }
  | {
      readonly kind: "left"
      readonly load: number
      readonly hiddenForMs: number
      readonly at: number
    }
  | { readonly kind: "tick"; readonly at: number }

export const INITIAL_GRID_PRESENCE = { latestLoad: 0 } satisfies GridPresence

/** `missedInRow` は格子のタブが無いという答えが続いた回数。 */
export type ViewWatch = {
  readonly missedInRow: number
}

export const INITIAL_VIEW_WATCH = { missedInRow: 0 } satisfies ViewWatch

/**
 * 事象1つを畳む。数える別れは最新の番号のページのものだけで、別れの番号は 1 以上なので、
 * 最初の読み込みまでは閉じない。
 * 別れのあと猶予のうちに読み込みが来れば取り消す（再読み込みで要求と別れが逆順に届いても）。
 */
export function foldGridPresence(
  presence: GridPresence,
  event: GridPageEvent,
): { readonly presence: GridPresence; readonly closed: boolean } {
  switch (event.kind) {
    case "loaded":
      return { presence: { latestLoad: presence.latestLoad + 1 }, closed: false }
    case "left":
      return {
        presence:
          event.load === presence.latestLoad && event.hiddenForMs <= LEAVE_HIDDEN_LIMIT_MS
            ? { ...presence, leftAt: event.at }
            : presence,
        closed: false,
      }
    case "tick":
      return {
        presence,
        closed: presence.leftAt !== undefined && event.at - presence.leftAt >= LEAVE_GRACE_MS,
      }
  }
}

/**
 * ホストへの問い合わせの答え1つを畳む。
 * 問い合わせの失敗は有無が分からないので数えず、続いた回数もそのまま残す（失敗を挟んだ「無い」は続いたとみなす）。
 */
export function foldViewPresence(
  watch: ViewWatch,
  presence: ViewPresence,
): { readonly watch: ViewWatch; readonly closed: boolean } {
  switch (presence.kind) {
    case "shown":
      return { watch: INITIAL_VIEW_WATCH, closed: false }
    case "gone": {
      const missedInRow = watch.missedInRow + 1
      return { watch: { missedInRow }, closed: missedInRow >= VIEW_MISSED_LIMIT }
    }
    case "failed":
      return { watch, closed: false }
  }
}
