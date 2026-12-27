// コマンドのルータを、画面と同じ門（照合と断る条件）ごと手元で呼ぶ client。
// 結果は `{ ok: true }`（値を返す手続きなら `{ ok: true, output }`）か、断った理由の `{ ok: false, reason }` に畳む。

import { createRouterClient, ORPCError } from "@orpc/server"
import { isPlainObject } from "remeda"

import type { CommandSession } from "../../src/server/session/core/command-session-port.ts"
import {
  type CommandRouterPorts,
  createCommandRouter,
  createServerRouter,
  type ServerRouterPorts,
} from "../../src/wiring/router.ts"

/** 手続きの照合に使う架空の起動トークンとオリジン（照合そのものは `isConnectionGranted` のテストが見る）。 */
const TEST_TOKEN = "架空のトークン"
const TEST_ORIGIN = "http://127.0.0.1:0"

const GRANTED_CONTEXT = {
  presentedToken: TEST_TOKEN,
  requestOrigin: undefined,
  startupToken: TEST_TOKEN,
  serverOrigin: TEST_ORIGIN,
}

export function createCommandClient(ports: CommandRouterPorts, session: CommandSession) {
  return createRouterClient(createCommandRouter(ports), {
    context: { ...GRANTED_CONTEXT, session },
    interceptors: [
      ({ next }) =>
        next().then(
          (output) => (output === undefined ? { ok: true } : { ok: true, output }),
          refusalOf,
        ),
    ],
  })
}

/** サーバに1つの手続きを、照合の門ごと手元で呼ぶ client。断られた理由は {@link refusalOf} で読む。 */
export function createServerClient(ports: ServerRouterPorts) {
  return createRouterClient(createServerRouter(ports), { context: GRANTED_CONTEXT })
}

/** 手続きの呼び出しを待ち、断られたらその理由を、通れば「受け付けた」を返す。 */
export async function refusalReasonOf(pending: Promise<unknown>): Promise<unknown> {
  try {
    await pending
  } catch (error) {
    if (error instanceof ORPCError && error.code === "REFUSED" && isPlainObject(error.data)) {
      return error.data["reason"]
    }
    throw error
  }
  return "受け付けた"
}

/**
 * 断られた手続き（契約に書いた `REFUSED`）を `{ ok: false, reason }` に畳む（それ以外の失敗は
 * テストの誤りなので投げ直す）。
 */
export function refusalOf(error: unknown): { readonly ok: false; readonly reason: unknown } {
  if (
    error instanceof ORPCError &&
    error.code === "REFUSED" &&
    error.defined &&
    isPlainObject(error.data)
  ) {
    return { ok: false, reason: error.data["reason"] }
  }
  throw error
}
