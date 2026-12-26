// `POST /resident` の照合と本文の読み取りを、本物のビューサーバへの要求で見る。

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type {
  ResidentAnswer,
  ResidentRequest,
} from "../../../../src/server/resident/core/resident-request.ts"
import { closeRunningView, startViewWith, TOKEN, viewOrigin } from "../../../fixture/view-server.ts"

/** 応答・標準エラーに出てはいけない、頼みの環境の値の目印。 */
const ENV_MARKER = "fictional-credential-7f3a"
const ADD = {
  kind: "add",
  cwd: "/架空の作業ツリー",
  env: { FICTIONAL_CREDENTIAL: ENV_MARKER },
} satisfies ResidentRequest
const ANSWER: ResidentAnswer = { kind: "refused", reason: "架空の断り" }

const written: string[] = []

beforeEach(() => {
  written.length = 0
  vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
    written.push(String(chunk))
    return true
  })
})

afterEach(closeRunningView)

async function start() {
  const received: ResidentRequest[] = []
  const server = await startViewWith({
    receiveResidentRequest: (request) => {
      received.push(request)
      return Promise.resolve(ANSWER)
    },
  })
  const origin = viewOrigin(server)
  return {
    received,
    origin,
    post: async (
      body: string,
      { token = TOKEN, headers = {} }: { token?: string; headers?: Record<string, string> } = {},
    ) => {
      const response = await fetch(`${origin}/resident?t=${token}`, {
        method: "POST",
        body,
        headers,
      })
      return { status: response.status, text: await response.text() }
    },
  }
}

describe("POST /resident", () => {
  it("起動トークンの合う頼みを受け手へ渡し、答えを JSON で返す", async () => {
    const { post, received, origin } = await start()

    expect(await post(JSON.stringify(ADD))).toEqual({ status: 200, text: JSON.stringify(ANSWER) })
    expect((await post(JSON.stringify(ADD), { headers: { origin } })).status).toBe(200)
    expect(received).toEqual([ADD, ADD])
  })

  it.each([
    { name: "トークンが違う", options: { token: "違うトークン" }, body: ADD, status: 403 },
    {
      name: "他オリジンの",
      options: { headers: { origin: "http://127.0.0.1:1" } },
      body: ADD,
      status: 403,
    },
    { name: "種類を知らない", options: {}, body: { ...ADD, kind: "架空" }, status: 400 },
    {
      name: "環境の値が文字列でない",
      options: {},
      body: { ...ADD, env: { ...ADD.env, OTHER: 1 } },
      status: 400,
    },
    {
      name: "上限を超えた",
      options: {},
      body: { ...ADD, env: { ...ADD.env, OTHER: "x".repeat(2 * 1024 * 1024) } },
      status: 413,
    },
  ])("$name 頼みは受け手へ渡さず断り、環境の値を写さない", async ({ options, body, status }) => {
    const { post, received } = await start()

    const response = await post(JSON.stringify(body), options)

    expect(response.status).toBe(status)
    expect(received).toEqual([])
    expect(response.text + written.join("")).not.toContain(ENV_MARKER)
  })

  it("JSON でない本文は断る", async () => {
    const { post, received } = await start()

    expect((await post(`{"kind":"add","env":"${ENV_MARKER}`)).status).toBe(400)
    expect(received).toEqual([])
  })

  it("POST でない要求は受けない", async () => {
    const { origin } = await start()

    expect((await fetch(`${origin}/resident?t=${TOKEN}`)).status).toBe(404)
  })
})
