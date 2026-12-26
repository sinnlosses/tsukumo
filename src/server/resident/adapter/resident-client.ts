// 端末の側から、常駐のサーバへ `POST /resident` で頼む。
// 本文には端末の環境が入るので、失敗の理由に本文も URL も写さない。

import { request as httpRequest } from "node:http"

import { parseJsonWith } from "../../../shared/utils/parse-json.ts"
import { BIND_HOST } from "../../../shared/view-server/bind-host.ts"
import {
  RESIDENT_PATH,
  type ResidentAnswer,
  residentAnswerSchema,
  type ResidentRequest,
} from "../core/resident-request.ts"
import type { ServerLocation } from "../core/server-standing.ts"

/**
 * `unreachable` は、接続を断られたので頼みが届いていない。
 * `broken` は、頼みが届いたかもしれないのに答えを読めなかった。同じ頼みを送り直すと2回行われうる。
 */
export type ResidentReply =
  | { readonly kind: "answered"; readonly answer: ResidentAnswer }
  | { readonly kind: "unreachable" }
  | { readonly kind: "broken" }

/** `signal` が中断したら、答えを待つのをやめて `broken` を返す。 */
export function askResidentServer(
  location: ServerLocation,
  request: ResidentRequest,
  signal?: AbortSignal,
): Promise<ResidentReply> {
  return new Promise((resolve) => {
    const sending = httpRequest(
      {
        host: BIND_HOST,
        port: location.port,
        method: "POST",
        path: `${RESIDENT_PATH}${new URL(location.url).search}`,
        headers: { "content-type": "application/json; charset=utf-8" },
        signal,
      },
      (response) => {
        const chunks: string[] = []
        response.setEncoding("utf8")
        response.on("data", (chunk: string) => chunks.push(chunk))
        response.on("end", () => {
          const answer = parseJsonWith(residentAnswerSchema, chunks.join(""))
          resolve(answer === undefined ? { kind: "broken" } : { kind: "answered", answer })
        })
        response.on("error", () => {
          resolve({ kind: "broken" })
        })
      },
    )
    sending.on("error", (error) => {
      resolve({
        kind: "code" in error && error.code === "ECONNREFUSED" ? "unreachable" : "broken",
      })
    })
    sending.end(JSON.stringify(request))
  })
}
