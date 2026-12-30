import { createRouterClient } from "@orpc/server"
import { describe, expect, it } from "vitest"

import { sessionDigestProcedure } from "../../../../src/server/session/adapter/session-digest-procedure.ts"
import { FAKE_SESSION_DIGEST, FAKE_SESSION_TURN_LIST } from "../../../fixture/session-driver.ts"

describe("sessionDigest の手続き", () => {
  it("セッションの ID の綴りなら口へ渡し、綴りでなければ口を呼ばずに契約で断る", async () => {
    const asked: string[] = []
    const client = createRouterClient(
      sessionDigestProcedure({
        readSessionDigest: (sessionId) => {
          asked.push(sessionId)
          return Promise.resolve(FAKE_SESSION_DIGEST)
        },
        readSessionTurns: (sessionId) => {
          asked.push(sessionId)
          return Promise.resolve(FAKE_SESSION_TURN_LIST)
        },
      }),
    )

    expect(await client.read({ sessionId: "listed-session" })).toEqual(FAKE_SESSION_DIGEST)
    expect(await client.turns({ sessionId: "listed-session" })).toEqual(FAKE_SESSION_TURN_LIST)
    await expect(client.read({ sessionId: "../listed-session" })).rejects.toThrow(
      "Input validation failed",
    )
    await expect(client.turns({ sessionId: "../listed-session" })).rejects.toThrow(
      "Input validation failed",
    )
    expect(asked).toEqual(["listed-session", "listed-session"])
  })
})
