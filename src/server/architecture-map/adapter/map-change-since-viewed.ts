// 前回見終えた時点（commit）からの変更を、地図のモジュールごとの commit の数にする。
// 基準が無い・今の HEAD の祖先でないときは、別の基準に替えず「比べられない」で返す。

import { matchesGlob } from "node:path"

import type {
  MapChangesResponse,
  MapViewedResponse,
} from "../../../shared/architecture-map/map-change-since-viewed.ts"
import { changeFrequencyOf } from "../core/map-change-frequency.ts"
import { boxIndexOf } from "../core/map-view.ts"
import { readArchitectureMapFile } from "./architecture-map-file.ts"
import type { ChangeLog } from "./architecture-map-view.ts"

/** 基準から今の HEAD までの commit の並び。 */
export type CommitsSinceBase = ChangeLog | { readonly kind: "not-ancestor" }

/** 前回見終えた時点の記憶の口と、git の読みの口（中身は配線が渡す）。 */
export type MapViewedPorts = {
  readonly readBase: () =>
    | { readonly kind: "known"; readonly commit: string }
    | { readonly kind: "none" }
  readonly writeBase: (commit: string) => boolean
  readonly readHead: () => Promise<
    { readonly kind: "read"; readonly sha: string } | { readonly kind: "uncounted" }
  >
  readonly listCommitsSince: (base: string) => Promise<CommitsSinceBase>
}

export async function readMapChanges(
  cwd: string,
  ports: MapViewedPorts,
): Promise<MapChangesResponse> {
  const read = await readArchitectureMapFile(cwd)
  if (read.kind !== "map") {
    return read
  }
  const base = ports.readBase()
  if (base.kind === "none") {
    return { kind: "incomparable", reason: "no-base" }
  }
  const log = await ports.listCommitsSince(base.commit)
  if (log.kind === "not-ancestor") {
    return { kind: "incomparable", reason: "not-ancestor" }
  }
  if (log.kind === "uncounted") {
    return { kind: "incomparable", reason: "history-unreadable" }
  }
  const modules = boxIndexOf(read.map.boxes)
    .order.filter((node) => !node.external)
    .flatMap((node) => {
      const { commitCount } = changeFrequencyOf(node.paths, log.commits, matchesGlob)
      return commitCount === 0 ? [] : [{ id: node.id, commitCount }]
    })
  return { kind: "ready", modules }
}

export async function markMapViewed(ports: MapViewedPorts): Promise<MapViewedResponse> {
  const head = await ports.readHead()
  if (head.kind !== "read") {
    return { kind: "failed" }
  }
  return ports.writeBase(head.sha) ? { kind: "marked" } : { kind: "failed" }
}
