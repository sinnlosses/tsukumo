// 前回の閲覧からの変更の応答を、画面が読む3つの状態にする。
// 差分があるあいだだけ `diff`。差分が無い・まだ届かない・地図が読めないときは `none`。基準と比べられないときは `incomparable`。

import type { MapChangesResponse } from "../../../../shared/architecture-map/map-change-since-viewed.ts"

export type MapSinceViewed =
  | { readonly kind: "diff"; readonly commits: ReadonlyMap<string, number> }
  | {
      readonly kind: "incomparable"
      readonly reason: "no-base" | "not-ancestor" | "history-unreadable"
    }
  | { readonly kind: "none" }

export const NO_MAP_SINCE_VIEWED: MapSinceViewed = { kind: "none" }

export function mapSinceViewedOf(
  response: MapChangesResponse | { readonly kind: "pending" },
): MapSinceViewed {
  if (response.kind === "incomparable") {
    return response
  }
  if (response.kind !== "ready" || response.modules.length === 0) {
    return NO_MAP_SINCE_VIEWED
  }
  return {
    kind: "diff",
    commits: new Map(response.modules.map((module) => [module.id, module.commitCount])),
  }
}

/** 差分があるあいだの、前回の閲覧からの commits の数。差分が無ければ `undefined`。 */
export function commitsSinceViewedOf(
  sinceViewed: MapSinceViewed,
  boxId: string,
): number | undefined {
  return sinceViewed.kind === "diff" ? (sinceViewed.commits.get(boxId) ?? 0) : undefined
}

const INCOMPARABLE_TEXT = {
  "no-base": "初めての閲覧なので、前回からの変更は出さない",
  "not-ancestor": "前回の閲覧の時点と比べられないので、前回からの変更は出さない",
  "history-unreadable": "履歴を読めないので、前回からの変更は出さない",
} as const satisfies Record<Extract<MapSinceViewed, { kind: "incomparable" }>["reason"], string>

export function incomparableTextOf(
  sinceViewed: Extract<MapSinceViewed, { kind: "incomparable" }>,
): string {
  return INCOMPARABLE_TEXT[sinceViewed.reason]
}
