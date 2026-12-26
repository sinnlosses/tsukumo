import { afterEach, describe, expect, it } from "vitest"

import { askResidentServer } from "../../../../src/server/resident/adapter/resident-client.ts"
import type { ResidentRequest } from "../../../../src/server/resident/core/resident-request.ts"
import type { ServerLocation } from "../../../../src/server/resident/core/server-standing.ts"
import { closeNetServer, listenOnEphemeralPort, portOf } from "../../../fixture/net-server.ts"
import { closeRunningView, startViewWith, TOKEN } from "../../../fixture/view-server.ts"

const ADD: ResidentRequest = { kind: "add", cwd: "/架空の作業ツリー", env: { FICTIONAL: "架空" } }

afterEach(closeRunningView)

function locationAt(port: number): ServerLocation {
  return { pid: 1, port, url: `http://127.0.0.1:${String(port)}/?t=${TOKEN}` }
}

describe("askResidentServer", () => {
  it("所在の起動トークンで頼みを届け、答えを返す", async () => {
    const received: ResidentRequest[] = []
    const server = await startViewWith({
      receiveResidentRequest: (request) => {
        received.push(request)
        return Promise.resolve({ kind: "refused", reason: "架空の断り" })
      },
    })

    const reply = await askResidentServer(locationAt(server.port), ADD)

    expect(reply).toEqual({
      kind: "answered",
      answer: { kind: "refused", reason: "架空の断り" },
    })
    expect(received).toEqual([ADD])
  })

  it("接続を断られたら、届いていないと言う", async () => {
    const holder = await listenOnEphemeralPort()
    const port = portOf(holder)
    await closeNetServer(holder)

    expect(await askResidentServer(locationAt(port), ADD)).toEqual({ kind: "unreachable" })
  })

  it.each([
    { name: "答える前に切れた", written: "" },
    {
      name: "答えの途中で切れた",
      written: 'HTTP/1.1 200 OK\r\ncontent-length: 100\r\n\r\n{"kind":"stop',
    },
    {
      name: "知らない答え",
      written: 'HTTP/1.1 200 OK\r\ncontent-length: 15\r\n\r\n{"kind":"架空"}',
    },
  ])("$name ときは、届いたかもしれないと言う", async ({ written }) => {
    const breaking = await listenOnEphemeralPort()
    breaking.on("connection", (socket) => {
      socket.once("data", () => {
        socket.end(written)
      })
    })
    try {
      expect(await askResidentServer(locationAt(portOf(breaking)), ADD)).toEqual({ kind: "broken" })
    } finally {
      await closeNetServer(breaking)
    }
  })
})
