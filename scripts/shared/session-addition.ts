// 起こした tsukumo に、起動時の件と同じ作業場所のセッションを加える口。E2E と画面の撮影が使う。

import { createORPCClient } from "@orpc/client"
import { RPCLink } from "@orpc/client/websocket"

import type { CommandDestination, ServerClient } from "../../src/shared/rpc.ts"
import { parseSessionOverviewChange } from "../../src/shared/session/session-overview.ts"
import { SESSION_SOCKET_PATH } from "../../src/shared/view-server/session-socket.ts"

/**
 * `count` 件を加え、どれも1度開いたことにする。
 * 疑似セッションは最初のタブが繋がるまで場面を流さないので、購読の最初のフレームを受け取って流し始めさせる。
 */
export async function addOpenedSessions(viewUrl: string, count: number): Promise<void> {
  if (count === 0) {
    return
  }
  const url = new URL(viewUrl)
  const socket = new WebSocket(`ws://${url.host}${SESSION_SOCKET_PATH}${url.search}`)
  const client: ServerClient = createORPCClient(
    new RPCLink<CommandDestination>({ websocket: socket }),
  )
  try {
    const change = parseSessionOverviewChange(await firstOf(await client.frame.overviews()))
    const listed = change?.kind === "all" ? change.overviews[0] : undefined
    if (listed === undefined) {
      throw new Error("作業場所を借りるセッションが無い")
    }
    for (let added = 0; added < count; added += 1) {
      const slot = await client.sessionRegistry.add({ cwd: listed.cwd })
      await firstOf(await client.frame.subscribe({ slot }))
    }
  } finally {
    socket.close()
  }
}

async function firstOf<T>(values: AsyncIterable<T>): Promise<T> {
  for await (const value of values) {
    return value
  }
  throw new Error("購読が値を流さずに終わった")
}
