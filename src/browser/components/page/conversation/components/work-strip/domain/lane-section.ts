// 「手順」の面とピルの「ほか」の一覧の並びを区分に分ける。区分は「この依頼」と、起点の依頼ごとの「前の依頼のレーン」。

import { parseLaneTaskId } from "../../../../../../../shared/session/lane.ts"
import type { LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import {
  type LaneOrigin,
  recordTimeAt,
} from "../../../../../../../shared/session/session-record.ts"

const MAIN_ROW_LABEL = "メイン"

/** 「メイン」の行の ID。レーンのタスク ID の枠に入れる表示名で、行の列の幅と選択の突き合わせに使う。 */
export const MAIN_ROW_ID: LaneTaskId = (() => {
  const id = parseLaneTaskId(MAIN_ROW_LABEL)
  if (id === undefined) {
    throw new Error("「メイン」の行の ID が空")
  }
  return id
})()

const OWN_HEADING = "この依頼"
const CARRIED_HEADING = "前の依頼のレーン"

/**
 * 区分の見出し。`carried` の `originTitle` は起点の依頼の文（起点の記録が集計期間から落ちていれば無い）、
 * `originAt` はその依頼の時刻（エポックのミリ秒。記録に時刻が無ければ無い）。
 */
export type LaneSectionHead =
  | { readonly kind: "own"; readonly heading: string }
  | {
      readonly kind: "carried"
      readonly heading: string
      readonly originTurnId: number
      readonly originTitle?: string
      readonly originAt?: number
    }

const CLOCK = new Intl.DateTimeFormat("ja-JP", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
})

/** 区分の見出しに添える、起点の依頼の題と時刻（「<題> · 13:00」）。起点の記録が落ちていれば時刻だけ、時刻も無ければ空。 */
export function laneSectionOriginOf(head: LaneSectionHead): string {
  if (head.kind === "own") {
    return ""
  }
  const clock = head.originAt === undefined ? "" : CLOCK.format(head.originAt)
  return [head.originTitle ?? "", clock].filter((part) => part !== "").join(" · ")
}

/** 区分の1行。`main` は「メイン」の行、`lane` はレーンの行。 */
export type LaneSectionEntry<V> =
  | { readonly kind: "main" }
  | { readonly kind: "lane"; readonly view: V }

export type LaneSection<V> = {
  readonly head: LaneSectionHead
  readonly entries: readonly LaneSectionEntry<V>[]
}

/**
 * レーンを区分に分ける。先頭は「この依頼」（`mainRow` なら「メイン」の行が頭。行が1つも無ければ出さない）、
 * 続けて起点の依頼ごとの「前の依頼のレーン」を新しい依頼から古い依頼の順に並べる。区分の中はレーンの開始の順（渡された順）のまま。
 * `originTitleOf` は起点の依頼の文を引く（引けなければ空の文字列）。
 */
export function laneSectionsOf<V extends { readonly origin?: LaneOrigin }>(
  views: readonly V[],
  input: {
    readonly mainRow: boolean
    readonly originTitleOf: (turnId: number) => string
  },
): readonly LaneSection<V>[] {
  const own = views.filter((view) => view.origin === undefined)
  const ownEntries: readonly LaneSectionEntry<V>[] = [
    ...(input.mainRow ? [{ kind: "main" } as const] : []),
    ...own.map((view) => ({ kind: "lane", view }) as const),
  ]
  const origins = new Map<number, V[]>()
  for (const view of views) {
    if (view.origin !== undefined) {
      origins.set(view.origin.turnId, [...(origins.get(view.origin.turnId) ?? []), view])
    }
  }
  const carried = [...origins.entries()]
    .toSorted(([a], [b]) => b - a)
    .map(([turnId, group]): LaneSection<V> => {
      const origin = group[0]?.origin
      const originAt = origin === undefined ? undefined : recordTimeAt(origin.at)
      const originTitle = input.originTitleOf(turnId)
      return {
        head: {
          kind: "carried",
          heading: CARRIED_HEADING,
          originTurnId: turnId,
          ...(originTitle === "" ? {} : { originTitle }),
          ...(originAt === undefined ? {} : { originAt }),
        },
        entries: group.map((view) => ({ kind: "lane", view })),
      }
    })
  return [
    ...(ownEntries.length === 0
      ? []
      : [{ head: { kind: "own", heading: OWN_HEADING }, entries: ownEntries } as const]),
    ...carried,
  ]
}
