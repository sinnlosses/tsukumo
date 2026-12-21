// ハブのページからハブのサーバへの要求。鍵はページの URL の `t` から付け、受けた JSON は境界で1回 parse する。

import { sessionTokenUrl } from "../../../../domain/session-token-url.ts"
import { HUB_ROUTE_PATHS, PORT_QUERY_NAME } from "../domain/hub-route.ts"
import { type HubSnapshot, hubSnapshotSchema } from "../domain/hub-snapshot.ts"
import {
  type HubWorktreeStateReading,
  hubWorktreeStatesSchema,
} from "../domain/hub-worktree-state.ts"

/** 前に出せなかったときは、サーバの応答の本文（タブが見つからない・失敗の理由）を `reason` にする。 */
export type BringToFrontResult =
  | { readonly kind: "brought" }
  | { readonly kind: "failed"; readonly reason: string }

/** 表示の形を読む。断られた・形が違うときは理由つきで reject する。 */
export async function fetchHubSnapshot(pageUrl: string): Promise<HubSnapshot> {
  const response = await fetch(sessionTokenUrl(HUB_ROUTE_PATHS.snapshot, pageUrl), {
    cache: "no-store",
  })
  if (!response.ok) {
    throw new Error(`部屋の並びを読めなかった（${String(response.status)}）`)
  }
  return hubSnapshotSchema.parse(await response.json())
}

/** 作業ツリーの様子を読む。断られた・形が違うときは reject する。 */
export async function fetchWorktreeStates(
  pageUrl: string,
): Promise<readonly HubWorktreeStateReading[]> {
  const response = await fetch(sessionTokenUrl(HUB_ROUTE_PATHS["worktree-states"], pageUrl), {
    cache: "no-store",
  })
  if (!response.ok) {
    throw new Error(`作業ツリーの様子を読めなかった（${String(response.status)}）`)
  }
  return hubWorktreeStatesSchema.parse(await response.json()).states
}

/** 外の部屋のタブを前に出すよう頼む。ハブのサーバに届かなければ reject する。 */
export async function bringRoomToFront(port: number, pageUrl: string): Promise<BringToFrontResult> {
  const url = new URL(sessionTokenUrl(HUB_ROUTE_PATHS["bring-to-front"], pageUrl), pageUrl)
  url.searchParams.set(PORT_QUERY_NAME, String(port))
  const response = await fetch(`${url.pathname}${url.search}`, { method: "POST" })
  return response.ok
    ? { kind: "brought" }
    : { kind: "failed", reason: (await response.text()).trim() }
}
