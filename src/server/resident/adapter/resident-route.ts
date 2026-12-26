// `POST /resident` の本文を読み、受け手の答えを JSON で返す。
// 照合は経路を持つサーバが済ませている。本文には端末の環境が入るので、断る応答にも失敗の記録にも本文を写さない。

import type { IncomingMessage, ServerResponse } from "node:http"

import { parseJsonWith } from "../../../shared/utils/parse-json.ts"
import { type ReceiveResidentRequest, residentRequestSchema } from "../core/resident-request.ts"

const REQUEST_BODY_LIMIT_BYTES = 2 * 1024 * 1024

export async function serveResidentRequest(
  request: IncomingMessage,
  response: ServerResponse,
  receive: ReceiveResidentRequest,
): Promise<void> {
  const body = await readBody(request)
  if (body === undefined) {
    writeJson(response, 413, { kind: "refused", reason: "頼みの本文が大きすぎる" })
    return
  }
  const parsed = parseJsonWith(residentRequestSchema, body)
  if (parsed === undefined) {
    writeJson(response, 400, { kind: "refused", reason: "頼みの本文の形が違う" })
    return
  }
  writeJson(response, 200, await receive(parsed))
}

/** 上限を越えた分は溜めずに読み捨て、undefined を返す（途中で切ると、断りの応答が送る側に届かない）。 */
async function readBody(request: IncomingMessage): Promise<string | undefined> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
    size += buffer.length
    if (size <= REQUEST_BODY_LIMIT_BYTES) {
      chunks.push(buffer)
    }
  }
  return size <= REQUEST_BODY_LIMIT_BYTES ? Buffer.concat(chunks).toString("utf8") : undefined
}

function writeJson(
  response: ServerResponse,
  status: number,
  answer: Awaited<ReturnType<ReceiveResidentRequest>>,
): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" })
  response.end(JSON.stringify(answer))
}
