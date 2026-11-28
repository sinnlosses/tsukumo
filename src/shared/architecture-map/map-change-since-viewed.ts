// 前回の閲覧からの変更の応答の形。運ぶのはモジュールの ID と commit の数だけで、commit の題・差分・作者は入らない。

import { z } from "zod"

import { MAP_UNREADABLE_REASONS } from "./architecture-map.ts"

/** 基準と比べられない理由。基準が無い（初めて）・基準が今の HEAD の祖先でない（rebase・別の枝・消えた commit）・履歴を読めない。 */
const MAP_CHANGES_INCOMPARABLE_REASONS = ["no-base", "not-ancestor", "history-unreadable"] as const

/**
 * 前回見終えた時点から今の HEAD までに入った commit の、モジュールごとの数。
 * 地図が無いときは `absent`、読めないときは理由つきの `unreadable`、基準と比べられないときは理由つきの `incomparable`。
 */
export const mapChangesResponseSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("absent") }),
  z.object({ kind: z.literal("unreadable"), reason: z.enum(MAP_UNREADABLE_REASONS) }),
  z.object({ kind: z.literal("incomparable"), reason: z.enum(MAP_CHANGES_INCOMPARABLE_REASONS) }),
  z.object({
    kind: z.literal("ready"),
    /** 1件以上の commit が当たったモジュールだけ。 */
    modules: z.array(z.object({ id: z.string(), commitCount: z.number().int().min(1) })).readonly(),
  }),
])

/** 基準を今の HEAD に進めた結果。HEAD を読めない・書けないときは `failed`。 */
export const mapViewedResponseSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("marked") }),
  z.object({ kind: z.literal("failed") }),
])

export type MapChangesResponse = z.infer<typeof mapChangesResponseSchema>
export type MapViewedResponse = z.infer<typeof mapViewedResponseSchema>
