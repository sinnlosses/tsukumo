// 地図のファイルの兆候（`measures.signs`）を、モジュールごとの件数と図の段の根拠に運ぶ。
// 読んだ値を数えて運ぶだけで、集計の規則も兆候を選ぶ基準も持たない。数え方は architecture-map の「tsukumo が読む意味」。

import type { MapAcknowledged, MapSign } from "../../../shared/architecture-map/architecture-map.ts"
import type { MapViewBox } from "../../../shared/architecture-map/map-view.ts"

type SignCount = NonNullable<MapViewBox["signCount"]>

/** 箱の ID から親の箱の ID。大の箱は載らない。 */
type Parents = ReadonlyMap<string, string>

type SignFields = Pick<MapViewBox, "signCount" | "signs" | "acknowledged" | "couplings">

/** 箱の列から、箱の ID と親の ID の対を作る。 */
export function parentsOf(
  nodes: readonly { readonly id: string; readonly parentId?: string }[],
): Parents {
  return new Map(
    nodes.flatMap((node) => (node.parentId === undefined ? [] : [[node.id, node.parentId]])),
  )
}

/** 指した箱の件数。掛かる兆候が無ければ 0 件。 */
export function signCountOf(signs: readonly MapSign[], parents: Parents, boxId: string): SignCount {
  return signCountsOf(signs, parents).get(boxId) ?? emptyCount()
}

/** 兆候を種類ごとに数えた全体の件数。組の兆候も1件。 */
export function signCountByKindOf(signs: readonly MapSign[]): Readonly<Record<string, number>> {
  const counts: Record<string, number> = {}
  for (const sign of signs) {
    const kind = kindNameOf(sign)
    counts[kind] = (counts[kind] ?? 0) + 1
  }
  return counts
}

/** 指した箱か子孫を場所に含む元の兆候。 */
export function signsWithin(
  signs: readonly MapSign[],
  parents: Parents,
  boxId: string,
): readonly MapSign[] {
  return signs.filter((sign) => boxesCarrying(sign, parents).has(boxId))
}

/** 指した箱か子孫を場所に含む承知した兆候。 */
export function acknowledgedWithin(
  acknowledged: readonly MapAcknowledged[],
  parents: Parents,
  boxId: string,
): readonly MapAcknowledged[] {
  return acknowledged.filter((sign) => boxesCarrying(sign, parents).has(boxId))
}

/**
 * 図の箱の兆候の欄を作る関数。件数は全部の図の箱に付け、根拠（`signs`・`acknowledged`・`couplings`）は場所が中の段の箱だけに付ける。
 * 承知した兆候は件数に数えない。
 * `resolveIds` は箱の ID を図の段の箱の ID に置き換え、置き換えられなければ空。
 */
export function signFieldsOf(
  signs: readonly MapSign[],
  acknowledged: readonly MapAcknowledged[],
  parents: Parents,
  resolveIds: (id: string) => readonly string[],
): (node: { readonly id: string; readonly level: number }) => SignFields {
  const counts = signCountsOf(signs, parents)
  return (node) => {
    const fields: SignFields = { signCount: counts.get(node.id) ?? emptyCount() }
    if (node.level !== 2) {
      return fields
    }
    const own = signs.filter((sign) => sign.boxes.includes(node.id))
    const couplings = own.flatMap((sign) =>
      sign.kind === "hidden-coupling"
        ? sign.boxes
            .filter((id) => id !== node.id)
            .flatMap(resolveIds)
            .filter((box) => box !== node.id)
            .map((box) => ({ box, coChanges: sign.coChanges }))
        : [],
    )
    const ownAcknowledged = acknowledged.filter((sign) => sign.boxes.includes(node.id))
    return {
      ...fields,
      ...(own.length === 0 ? {} : { signs: own }),
      ...(ownAcknowledged.length === 0 ? {} : { acknowledged: ownAcknowledged }),
      ...(couplings.length === 0 ? {} : { couplings }),
    }
  }
}

/**
 * 循環依存の輪のエッジを、図の段に置き換えて同じ組を足し合わせる。
 * `endsOf` は置き換えた両端（1組）で、描けないものと両端が同じになったものは空を返す。
 */
export function cycleEdgesOf(
  signs: readonly MapSign[],
  endsOf: (from: string, to: string) => readonly { readonly from: string; readonly to: string }[],
): readonly { readonly from: string; readonly to: string; readonly count: number }[] {
  const merged = new Map<string, { from: string; to: string; count: number }>()
  for (const sign of signs) {
    if (sign.kind !== "cycle") {
      continue
    }
    for (const edge of sign.edges) {
      for (const ends of endsOf(edge.from, edge.to)) {
        const key = `${ends.from}\0${ends.to}`
        const found = merged.get(key) ?? { ...ends, count: 0 }
        merged.set(key, { ...found, count: found.count + edge.count })
      }
    }
  }
  return [...merged.values()]
}

function emptyCount(): SignCount {
  return { total: 0, byKind: {} }
}

/** 兆候の種類の名前。知らない種類は `name`。 */
function kindNameOf(sign: MapSign): string {
  return sign.kind === "unknown" ? sign.name : sign.kind
}

/** 箱の ID とその祖先の ID（自身を含む）。 */
function selfAndAncestors(id: string, parents: Parents): readonly string[] {
  const parent = parents.get(id)
  return parent === undefined ? [id] : [id, ...selfAndAncestors(parent, parents)]
}

/** 兆候の場所のどれかを含む箱（場所の箱と、その祖先）。兆候1件につき箱ごとに1回。 */
function boxesCarrying(
  sign: { readonly boxes: readonly string[] },
  parents: Parents,
): ReadonlySet<string> {
  return new Set(sign.boxes.flatMap((id) => selfAndAncestors(id, parents)))
}

/** 箱ごとの件数。兆候が掛からない箱は載らない。 */
function signCountsOf(signs: readonly MapSign[], parents: Parents): ReadonlyMap<string, SignCount> {
  const counts = new Map<string, SignCount>()
  for (const sign of signs) {
    const kind = kindNameOf(sign)
    for (const id of boxesCarrying(sign, parents)) {
      const count = counts.get(id) ?? emptyCount()
      counts.set(id, {
        total: count.total + 1,
        byKind: { ...count.byKind, [kind]: (count.byKind[kind] ?? 0) + 1 },
      })
    }
  }
  return counts
}
