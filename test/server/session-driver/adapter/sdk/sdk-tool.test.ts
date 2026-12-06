import { describe, expect, it } from "vitest"

import { alwaysLoadedToolNames, listedToolNames } from "../../../../fixture/mcp-server.ts"
import { CHAT_MODE, toolServer, workServer } from "../../../../fixture/sdk-tool.ts"

// どのツールが載るか・呼ぶと何が返るかを、モデルが見るのと同じ MCP の `tools/list` /
// `tools/call` で確かめる（サーバの中身を覗かず、公開された口だけを通す）。

describe("tsukumoServer", () => {
  it("仕事のときは report と work_plan と phase_result と question_brief と report_part_card と map_box と permission_request が載り、remember / forget と見直しの2つは載らない", async () => {
    const names = await listedToolNames(workServer())

    expect(names).toEqual([
      "speak",
      "report",
      "work_plan",
      "phase_result",
      "question_brief",
      "report_part_card",
      "map_box",
      "permission_request",
    ])
  })

  it("仕事のときに常時読み込みの印が付くのは speak と work_plan と phase_result だけ", async () => {
    const names = await alwaysLoadedToolNames(workServer())

    expect([...names].toSorted()).toEqual(["phase_result", "speak", "work_plan"])
  })

  it("雑談のときに常時読み込みの印が付くのは speak だけ", async () => {
    const names = await alwaysLoadedToolNames(toolServer({ mode: CHAT_MODE }))

    expect(names).toEqual(["speak"])
  })

  it("雑談のときは remember と forget が載り、recall / recall_episode は載らない", async () => {
    const names = await listedToolNames(toolServer({ mode: CHAT_MODE }))

    expect(names).toEqual(["speak", "remember", "forget"])
    expect(names).not.toContain("map_box")
  })
})
