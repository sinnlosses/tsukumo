// やり取りの列の幅と、利用者が選んだ畳み。`localStorage` にこの2つだけ保存する（会話は保存しない）。
// 読み書きに失敗しても既定へ落ちるだけで、例外は投げない。

import { z } from "zod"

import { localPreference } from "../../../../../../utils/local-preference.ts"

/**
 * 利用者が選んだ畳み。`unset` のあいだは開いている（{@link isOutlineCollapsed}）。
 */
type OutlineCollapseChoice = "unset" | "collapsed" | "open"

export type OutlinePanel = {
  /**
   * ユーザーがドラッグで決めた幅（px）。
   * 左の列の幅へ引き継ぐ値で、列の幅そのものは左の列の幅に従う。
   */
  readonly widthPx?: number
  readonly collapse: OutlineCollapseChoice
}

const DEFAULT_OUTLINE_PANEL: OutlinePanel = {
  widthPx: undefined,
  collapse: "unset",
}

// 仕切りをどちらかの端まで詰めて操作不能にしないための可動域。
const OUTLINE_WIDTH_MIN_PX = 128
const OUTLINE_WIDTH_MAX_PX = 384

const COLLAPSE_CHOICES = ["unset", "collapsed", "open"] satisfies readonly OutlineCollapseChoice[]

/** 実際に畳むか。畳むのは利用者が畳むを選んだときだけ。 */
export function isOutlineCollapsed(choice: OutlineCollapseChoice): boolean {
  return choice === "collapsed"
}

// 幅か畳みのどちらかが不正なら全体を既定に落とす。
const preference = localPreference(
  "tsukumo-outline-panel:v1",
  z.object({
    widthPx: z.number().min(OUTLINE_WIDTH_MIN_PX).max(OUTLINE_WIDTH_MAX_PX).optional(),
    collapse: z.enum(COLLAPSE_CHOICES),
  }),
  DEFAULT_OUTLINE_PANEL,
)

export const loadOutlinePanel: () => OutlinePanel = preference.load

export const saveOutlinePanel: (value: OutlinePanel) => void = preference.save
