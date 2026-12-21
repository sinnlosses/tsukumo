import { describe, expect, it } from "vitest"

import { readRoomMessage } from "../../../../../../src/browser/components/page/hub/domain/room-message.ts"
import {
  GRID_JUMP_AWAITING_COMMAND,
  GRID_KEY_MESSAGE_KIND,
  GRID_ROOM_DIGEST_MESSAGE_KIND,
  GRID_ROOM_READY_MESSAGE_KIND,
  GRID_ROOM_STATUS_MESSAGE_KIND,
  GRID_TOGGLE_MESSAGE_KIND,
  type GridRoomDigest,
} from "../../../../../../src/browser/lib/grid-key.ts"

const PORT = 7327
const ROOM_ORIGIN = `http://127.0.0.1:${String(PORT)}`

const DIGEST = {
  speaker: "架空の精霊",
  faceUrl: `${ROOM_ORIGIN}/character/fictional/face.png`,
  progress: {
    kind: "shown",
    segments: ["done", "current", "asking", "upcoming"],
    position: "2/4",
    headLabel: "架空のフェーズ",
    elapsed: "経過 12秒",
    estimate: "あと1〜2分",
  },
  latestSpeech: "架空のセリフ",
} as const satisfies GridRoomDigest

function read(data: unknown): ReturnType<typeof readRoomMessage> {
  return readRoomMessage(data, PORT, ROOM_ORIGIN)
}

describe("readRoomMessage", () => {
  it("準備・⌥⌥・状態の語を、送り主の部屋の入力に読む", () => {
    expect(read({ kind: GRID_ROOM_READY_MESSAGE_KIND })).toEqual({ kind: "room-ready", port: PORT })
    expect(read({ kind: GRID_TOGGLE_MESSAGE_KIND })).toEqual({ kind: "open", port: PORT })
    expect(read({ kind: GRID_ROOM_STATUS_MESSAGE_KIND, status: "awaiting-answer" })).toEqual({
      kind: "room-status",
      port: PORT,
      status: "awaiting-answer",
    })
  })

  it("キーは 0〜9 の数字と、答え待ちへ移る操作だけを読む", () => {
    expect(read({ kind: GRID_KEY_MESSAGE_KIND, digit: 0 })).toEqual({ kind: "digit", digit: 0 })
    expect(read({ kind: GRID_KEY_MESSAGE_KIND, digit: 9 })).toEqual({ kind: "digit", digit: 9 })
    expect(read({ kind: GRID_KEY_MESSAGE_KIND, command: GRID_JUMP_AWAITING_COMMAND })).toEqual({
      kind: "jump-awaiting",
    })
  })

  it.each([
    ["知らない kind", { kind: "tsukumo-grid-unknown" }],
    ["オブジェクトでない", "tsukumo-grid-key"],
    ["知らない状態の語", { kind: GRID_ROOM_STATUS_MESSAGE_KIND, status: "sleeping" }],
    ["10 の数字", { kind: GRID_KEY_MESSAGE_KIND, digit: 10 }],
    ["整数でない数字", { kind: GRID_KEY_MESSAGE_KIND, digit: 1.5 }],
    ["知らない操作", { kind: GRID_KEY_MESSAGE_KIND, command: "stop-all" }],
  ])("%sは捨てる", (_, data) => {
    expect(read(data)).toBe("none")
  })

  it("様子は形を確かめてから読む", () => {
    expect(read({ kind: GRID_ROOM_DIGEST_MESSAGE_KIND, digest: DIGEST })).toEqual({
      kind: "room-digest",
      port: PORT,
      digest: DIGEST,
    })
    expect(
      read({
        kind: GRID_ROOM_DIGEST_MESSAGE_KIND,
        digest: { speaker: "架空", progress: { kind: "none" } },
      }),
    ).toEqual({
      kind: "room-digest",
      port: PORT,
      digest: { speaker: "架空", progress: { kind: "none" } },
    })
  })

  it("様子の差し色は #rrggbb の形なら受ける", () => {
    const digest = { ...DIGEST, accent: "#6FE3CD" }

    expect(read({ kind: GRID_ROOM_DIGEST_MESSAGE_KIND, digest })).toEqual({
      kind: "room-digest",
      port: PORT,
      digest,
    })
  })

  it.each([
    ["顔がほかのオリジン", { ...DIGEST, faceUrl: "http://127.0.0.1:9999/character/x/face.png" }],
    ["顔が URL でない", { ...DIGEST, faceUrl: "face.png" }],
    ["差し色が #rrggbb でない", { ...DIGEST, accent: "red;background:url(x)" }],
    ["知らない帯の区間", { ...DIGEST, progress: { ...DIGEST.progress, segments: ["skipped"] } }],
    ["話し手が無い", { progress: { kind: "none" } }],
    ["セリフが字でない", { ...DIGEST, latestSpeech: 1 }],
  ])("様子の%sなら捨てる", (_, digest) => {
    expect(read({ kind: GRID_ROOM_DIGEST_MESSAGE_KIND, digest })).toBe("none")
  })
})
