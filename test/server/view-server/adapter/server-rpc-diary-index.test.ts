import { createORPCClient, ORPCError } from "@orpc/client"
import { RPCLink } from "@orpc/client/fetch"
import { afterEach, describe, expect, it } from "vitest"

import type { DiaryIndex } from "../../../../src/shared/achievement/diary-index.ts"
import { RPC_PATH, type RpcClient } from "../../../../src/shared/rpc.ts"
import { dateKey } from "../../../fixture/date-key.ts"
import {
  closeRunningView,
  noCharacterAsset,
  noPromptImage,
  startView,
  TOKEN,
  viewOrigin,
} from "../../../fixture/view-server.ts"

afterEach(closeRunningView)

describe("achievement.diaryIndex", () => {
  it("ports の応答をそのまま返す", async () => {
    const index: DiaryIndex = [
      { date: dateKey("2026-09-21"), dayName: "架空の名前" },
      { date: dateKey("2026-09-20") },
    ]
    const server = await startView(noCharacterAsset, noPromptImage, {
      readDiaryIndex: () => Promise.resolve(index),
    })
    const url = new URL(`${viewOrigin(server)}${RPC_PATH}`)
    url.searchParams.set("t", TOKEN)
    const client: RpcClient = createORPCClient(new RPCLink({ url: url.toString() }))

    expect(await client.achievement.diaryIndex()).toEqual(index)
  })

  it("トークンが無い・違うときは 403 で、口を呼ばない", async () => {
    let asked = 0
    const server = await startView(noCharacterAsset, noPromptImage, {
      readDiaryIndex: () => {
        asked += 1
        return Promise.resolve([])
      },
    })
    for (const token of [undefined, "ちがう"]) {
      const url = new URL(`${viewOrigin(server)}${RPC_PATH}`)
      if (token !== undefined) {
        url.searchParams.set("t", token)
      }
      const client: RpcClient = createORPCClient(new RPCLink({ url: url.toString() }))
      const error = await client.achievement.diaryIndex().then(
        () => undefined,
        (caught: unknown) => caught,
      )
      expect(error).toBeInstanceOf(ORPCError)
      expect(error).toMatchObject({ code: "FORBIDDEN", status: 403 })
    }
    expect(asked).toBe(0)
  })
})
