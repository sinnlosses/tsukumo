// 打ち直したハブが、動いているハブへ「画面を出す」（と N 個起こす）を頼む要求と、その本文の形。
// 動いているハブのサーバは同じ `reopenRequestSchema` で本文を境界の parse にかける。

import { isAbsolute } from "node:path"

import { z } from "zod"

import { VIEW_PORT_FALLBACK_ATTEMPTS } from "../../src/server/view-server/core/port-resolution.ts"
import { SESSION_TOKEN_QUERY_NAME } from "../../src/shared/view-server/session-socket.ts"
import { roomGridReopenPath } from "./room-grid.ts"

/** これを過ぎても答えないハブは、答えないものとして新しく起きる。 */
const REOPEN_TIMEOUT_MS = 3_000

/** `cwd` は打ち直した場所（子を起こす場所）、`count` は起こす数で、省くと画面を出すだけ。 */
export const reopenRequestSchema = z.object({
  cwd: z.string().refine((cwd) => isAbsolute(cwd), "cwd は絶対パスで渡す"),
  count: z.number().int().min(1).max(VIEW_PORT_FALLBACK_ATTEMPTS).optional(),
})

export type ReopenRequest = Readonly<z.infer<typeof reopenRequestSchema>>

/** `rejected` は本文の誤りで、`reason` はハブが返した理由。`no-answer` は接続できない・時間切れ・ほかの状態。 */
export type ReopenAnswer =
  | { readonly kind: "accepted" }
  | { readonly kind: "rejected"; readonly reason: string }
  | { readonly kind: "no-answer" }

/** 所在の URL（鍵入り）のハブへ頼む。失敗を例外にせず、答えの種類で返す。 */
export async function askHubToReopen(
  hubUrl: string,
  request: ReopenRequest,
): Promise<ReopenAnswer> {
  const parsed = URL.parse(hubUrl)
  const key = parsed?.searchParams.get(SESSION_TOKEN_QUERY_NAME) ?? undefined
  if (parsed === null || key === undefined) {
    return { kind: "no-answer" }
  }
  try {
    const response = await fetch(new URL(roomGridReopenPath(key), parsed), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(REOPEN_TIMEOUT_MS),
    })
    const body = await response.text()
    switch (response.status) {
      case 202:
        return { kind: "accepted" }
      case 400:
        return { kind: "rejected", reason: body }
      default:
        return { kind: "no-answer" }
    }
  } catch {
    // 接続できない・時間切れは、ハブが答えないことと同じに扱う
    return { kind: "no-answer" }
  }
}
