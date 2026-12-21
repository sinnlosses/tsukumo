// ハブのページからハブのサーバへの要求。鍵はページの URL の `t` から付け、受けた JSON は境界で1回 parse する。

import { sessionTokenUrl } from "../../../../domain/session-token-url.ts"
import {
  type HubOperationReply,
  type HubOperationRequest,
  hubRevisionSchema,
  type HubWorktreeInspection,
  hubWorktreeInspectionSchema,
} from "../domain/hub-operation.ts"
import { CHILD_QUERY_NAME, HUB_ROUTE_PATHS, PORT_QUERY_NAME } from "../domain/hub-route.ts"
import { type HubSnapshot, hubSnapshotSchema } from "../domain/hub-snapshot.ts"
import {
  type HubWorktreeStateReading,
  hubWorktreeStatesSchema,
} from "../domain/hub-worktree-state.ts"

/** 前に出せなかったときは、サーバの応答の本文（タブが見つからない・失敗の理由）を `reason` にする。 */
export type BringToFrontResult =
  | { readonly kind: "brought" }
  | { readonly kind: "failed"; readonly reason: string }

export type WorktreeInspectionReply =
  | { readonly kind: "inspected"; readonly view: HubWorktreeInspection }
  | { readonly kind: "refused"; readonly text: string }

const UNREACHABLE = "ハブに届かなかった"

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

/** 操作を1つ送る。reject せず、届かなかったら断られた答えに畳む。 */
export async function sendHubOperation(
  request: HubOperationRequest,
  pageUrl: string,
): Promise<HubOperationReply> {
  const url = new URL(sessionTokenUrl(HUB_ROUTE_PATHS[request.route], pageUrl), pageUrl)
  if ("child" in request) {
    url.searchParams.set(CHILD_QUERY_NAME, String(request.child))
  }
  const sent = await post(`${url.pathname}${url.search}`, "body" in request ? request.body : "none")
  return sent === "unreachable"
    ? { kind: "refused", text: UNREACHABLE }
    : { kind: sent.ok ? "accepted" : "refused", text: sent.text }
}

/** 作業ツリーを消す前の検査。答えは境界で parse し、形が違えば reject する。 */
export async function inspectWorktree(
  path: string,
  pageUrl: string,
): Promise<WorktreeInspectionReply> {
  const sent = await post(sessionTokenUrl(HUB_ROUTE_PATHS["inspect-worktree"], pageUrl), { path })
  if (sent === "unreachable") {
    return { kind: "refused", text: UNREACHABLE }
  }
  return sent.ok
    ? { kind: "inspected", view: hubWorktreeInspectionSchema.parse(JSON.parse(sent.text)) }
    : { kind: "refused", text: sent.text }
}

/** 子の今の版。断られた・形が違うときは reject する。 */
export async function fetchHubRevision(pageUrl: string): Promise<number> {
  const response = await fetch(sessionTokenUrl(HUB_ROUTE_PATHS.revision, pageUrl), {
    cache: "no-store",
  })
  if (!response.ok) {
    throw new Error(`版を読めなかった（${String(response.status)}）`)
  }
  return hubRevisionSchema.parse(await response.json()).revision
}

async function post(
  url: string,
  body: object | "none",
): Promise<{ readonly ok: boolean; readonly text: string } | "unreachable"> {
  try {
    const response = await fetch(
      url,
      body === "none"
        ? { method: "POST" }
        : {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          },
    )
    return { ok: response.ok, text: (await response.text()).trim() }
  } catch {
    // 届かなかったことは呼ぶ側が断られた答えとして画面に出す。
    return "unreachable"
  }
}
