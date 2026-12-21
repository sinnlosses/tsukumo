import { createServer, type Server } from "node:http"

import { afterEach, describe, expect, test } from "vitest"

import { askHubToReopen, type ReopenRequest } from "../../../scripts/hub/reopen-hub.ts"
import { hubRoutePath } from "../../../scripts/hub/room-grid.ts"

const FAKE_GRID_KEY = "fakegridkey0000111122223333444455"
const REQUEST = { cwd: "/架空/作業場", count: 2 } satisfies ReopenRequest

type Received = {
  readonly method?: string
  readonly url?: string
  readonly origin?: string
  readonly body: string
}

const servers: Server[] = []

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise((resolve) => {
          server.close(resolve)
        }),
    ),
  )
})

/** 何を受けても `status` と `body` を返すサーバを待ち受けさせ、ハブの所在の URL と受けた要求を返す。 */
async function serve(
  status: number,
  body = "",
): Promise<{ readonly hubUrl: string; readonly received: readonly Received[] }> {
  const received: Received[] = []
  const server = createServer((request, response) => {
    const chunks: string[] = []
    request.setEncoding("utf8")
    request.on("data", (chunk: string) => chunks.push(chunk))
    request.on("end", () => {
      received.push({
        method: request.method,
        url: request.url,
        origin: request.headers.origin,
        body: chunks.join(""),
      })
      response.writeHead(status)
      response.end(body)
    })
  })
  servers.push(server)
  const port = await listenOnFreePort(server)
  return {
    hubUrl: `http://127.0.0.1:${String(port)}${hubRoutePath("grid", FAKE_GRID_KEY)}`,
    received,
  }
}

function listenOnFreePort(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      if (address === null || typeof address === "string") {
        reject(new Error("待ち受けのポートが読めない"))
        return
      }
      resolve(address.port)
    })
  })
}

describe("askHubToReopen", () => {
  test("202 なら accepted で、鍵入りの打ち直しの口へ Origin なしで本文を POST している", async () => {
    const hub = await serve(202)

    expect(await askHubToReopen(hub.hubUrl, REQUEST)).toEqual({ kind: "accepted" })
    expect(hub.received).toEqual([
      {
        method: "POST",
        url: hubRoutePath("reopen", FAKE_GRID_KEY),
        origin: undefined,
        body: JSON.stringify(REQUEST),
      },
    ])
  })

  test("400 なら rejected で、本文を理由にする", async () => {
    const hub = await serve(400, "実在するディレクトリでない")

    expect(await askHubToReopen(hub.hubUrl, REQUEST)).toEqual({
      kind: "rejected",
      reason: "実在するディレクトリでない",
    })
  })

  test.each([403, 503])("%i なら no-answer", async (status) => {
    const hub = await serve(status)

    expect(await askHubToReopen(hub.hubUrl, REQUEST)).toEqual({ kind: "no-answer" })
  })

  test("閉じたポートなら no-answer", async () => {
    const server = createServer()
    const port = await listenOnFreePort(server)
    await new Promise((resolve) => {
      server.close(resolve)
    })

    expect(
      await askHubToReopen(
        `http://127.0.0.1:${String(port)}${hubRoutePath("grid", FAKE_GRID_KEY)}`,
        REQUEST,
      ),
    ).toEqual({ kind: "no-answer" })
  })
})
