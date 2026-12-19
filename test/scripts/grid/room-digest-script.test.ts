// 格子のページの、一覧の行の様子の要求と受け口の断片を、`node:vm` で評価して確かめる。
// 文脈にストレージ・`console`・`document` を置かないので、断片がそれらに触れると評価か受け口が落ちる。

import { createContext, runInContext } from "node:vm"

import { describe, expect, it } from "vitest"

import { roomDigestScript } from "../../../scripts/grid/room-digest-script.ts"
import {
  GRID_DIGEST_REQUEST_MESSAGE_KIND,
  GRID_ROOM_DIGEST_MESSAGE_KIND,
  GRID_ROOM_READY_MESSAGE_KIND,
  type GridRoomDigest,
} from "../../../src/browser/lib/grid-key.ts"

const ROOM_ORIGIN = "http://127.0.0.1:7327"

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

type GridPage = {
  readonly room: object
  readonly stranger: object
  readonly posted: readonly { readonly message: unknown; readonly targetOrigin: string }[]
  readonly receive: (source: object, data: unknown) => void
  readonly drawn: readonly number[]
  readonly digests: () => ReadonlyMap<number, unknown>
}

function loadGridPage(): GridPage {
  const posted: { readonly message: unknown; readonly targetOrigin: string }[] = []
  const room = {
    postMessage: (message: unknown, targetOrigin: string) => {
      posted.push({ message, targetOrigin })
    },
  }
  const drawn: number[] = []
  const listeners: ((event: { readonly source: object; readonly data: unknown }) => void)[] = []
  const context = createContext({
    URL,
    frames: [{ src: `${ROOM_ORIGIN}/?t=fake0000aaaa1111bbbb2222cccc3333`, contentWindow: room }],
    roomReadyMessageKind: GRID_ROOM_READY_MESSAGE_KIND,
    drawRoomDigest: (index: number) => {
      drawn.push(index)
    },
    addEventListener: (type: string, listener: (typeof listeners)[number]) => {
      if (type === "message") {
        listeners.push(listener)
      }
    },
  })
  runInContext(roomDigestScript(), context)
  return {
    room,
    stranger: { postMessage: () => {} },
    posted,
    drawn,
    receive: (source, data) => {
      listeners.forEach((listener) => {
        listener({ source, data })
      })
    },
    digests: () => new Map(runInContext("roomDigests", context)),
  }
}

describe("roomDigestScript", () => {
  it("自分の iframe の READY を受けると、その iframe のオリジン宛てで様子を求める", () => {
    const page = loadGridPage()

    page.receive(page.stranger, { kind: GRID_ROOM_READY_MESSAGE_KIND })
    page.receive(page.room, { kind: GRID_ROOM_READY_MESSAGE_KIND })

    expect(page.posted).toEqual([
      { message: { kind: GRID_DIGEST_REQUEST_MESSAGE_KIND }, targetOrigin: ROOM_ORIGIN },
    ])
  })

  it("届いた様子は、知っている欄だけを写して部屋の番号ごとに持つ", () => {
    const page = loadGridPage()

    page.receive(page.room, {
      kind: GRID_ROOM_DIGEST_MESSAGE_KIND,
      digest: { ...DIGEST, unknown: "架空の欄" },
    })

    expect(page.digests()).toEqual(new Map([[0, DIGEST]]))
    expect(page.drawn).toEqual([0])
  })

  it("進行の無い様子と、顔とセリフを省いた様子も受ける", () => {
    const page = loadGridPage()
    const digest = { speaker: "架空の精霊", progress: { kind: "none" } }

    page.receive(page.room, { kind: GRID_ROOM_DIGEST_MESSAGE_KIND, digest })

    expect(page.digests()).toEqual(new Map([[0, digest]]))
  })

  it.each([
    ["話し手が文字列でない", { ...DIGEST, speaker: 1 }],
    ["区間に4語の外の語がある", { ...DIGEST, progress: { ...DIGEST.progress, segments: ["x"] } }],
    ["区間が並びでない", { ...DIGEST, progress: { ...DIGEST.progress, segments: "done" } }],
    ["見出しが無い", { ...DIGEST, progress: { ...DIGEST.progress, headLabel: undefined } }],
    ["目安が文字列でない", { ...DIGEST, progress: { ...DIGEST.progress, estimate: 1 } }],
    ["進行の種類が違う", { ...DIGEST, progress: { kind: "架空" } }],
    ["顔の URL が別のオリジン", { ...DIGEST, faceUrl: "http://127.0.0.1:9999/face.png" }],
    ["顔の URL が URL でない", { ...DIGEST, faceUrl: "架空" }],
    ["セリフが文字列でない", { ...DIGEST, latestSpeech: ["架空のセリフ"] }],
    ["様子が無い", undefined],
  ])("%sときは捨てる", (_, digest) => {
    const page = loadGridPage()

    page.receive(page.room, { kind: GRID_ROOM_DIGEST_MESSAGE_KIND, digest })

    expect(page.digests()).toEqual(new Map())
    expect(page.drawn).toEqual([])
  })

  it("自分の iframe でない送り主の様子は捨てる", () => {
    const page = loadGridPage()

    page.receive(page.stranger, { kind: GRID_ROOM_DIGEST_MESSAGE_KIND, digest: DIGEST })

    expect(page.digests()).toEqual(new Map())
  })
})
