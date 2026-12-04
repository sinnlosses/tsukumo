// タスクのモーダルの左の一覧（表）の幅。`localStorage` に幅（px）だけ保存する。
// 読み書きに失敗しても既定（CSS の箱の幅の 64%）へ落ちるだけで、例外は投げない。

import { z } from "zod"

import { localPreference, type LocalPreferenceCodec } from "../../../utils/local-preference.ts"

// 仕切りをどちらかの端まで詰めて表も詳細も読めない幅にしないための可動域。
// 表の最小幅・詳細の最小幅・既定の比率は、CSS の `.task-board-list-column` の `clamp` と揃える。
const TASK_BOARD_LIST_WIDTH_MIN_PX = 480
const DETAIL_MIN_PX = 360
const DEFAULT_LIST_RATIO = 0.64

// 幅は JSON でなく数値の文字列（`"640"`）で保存する。
const pxCodec: LocalPreferenceCodec<number | undefined> = {
  parse: (raw) => Number(raw),
  serialize: (value) => String(value),
}

const preference = localPreference<number | undefined>(
  "tsukumo-task-board-list-width:v2",
  z.union([z.number().min(TASK_BOARD_LIST_WIDTH_MIN_PX), z.undefined()]),
  undefined,
  pxCodec,
)

/**
 * `LayoutResizer` の `toValue` にそのまま渡す。比率（0〜1）を、詳細の幅を残した可動域つきの px にする。
 * 箱が狭くて詳細に 360px を残すと表が最小幅を割るときは、表の最小幅を返す。
 */
export function taskBoardListWidthFromRatio(ratio: number, rect: DOMRect): number {
  return clampListWidth(Math.round(ratio * rect.width), rect.width)
}

/** 幅 `containerWidthPx` の器での、表の今の幅と可動域（px）。保存した幅が無ければ CSS の既定と同じ比率で求める。 */
export function taskBoardListWidthRange(
  containerWidthPx: number,
  savedPx?: number,
): { readonly now: number; readonly min: number; readonly max: number } {
  return {
    now: clampListWidth(
      savedPx ?? Math.round(containerWidthPx * DEFAULT_LIST_RATIO),
      containerWidthPx,
    ),
    min: TASK_BOARD_LIST_WIDTH_MIN_PX,
    max: listWidthMax(containerWidthPx),
  }
}

/** 保存した幅。まだ一度も動かしていない・読めないときは `undefined`（CSS の既定に任せる）。 */
export const loadTaskBoardListWidth: () => number | undefined = preference.load

export function saveTaskBoardListWidth(px: number): void {
  preference.save(px)
}

function clampListWidth(px: number, containerWidthPx: number): number {
  return Math.max(TASK_BOARD_LIST_WIDTH_MIN_PX, Math.min(listWidthMax(containerWidthPx), px))
}

function listWidthMax(containerWidthPx: number): number {
  return Math.max(TASK_BOARD_LIST_WIDTH_MIN_PX, containerWidthPx - DETAIL_MIN_PX)
}
