import { describe, expect, it } from "vitest"

import type { RoomStatusEntry } from "../../../../../../src/browser/components/page/hub/domain/hub-page.ts"
import type { HubRoom } from "../../../../../../src/browser/components/page/hub/domain/hub-snapshot.ts"
import type { HubView } from "../../../../../../src/browser/components/page/hub/domain/hub-view.ts"
import { roomRowViewOf } from "../../../../../../src/browser/components/page/hub/domain/room-row-view.ts"
import type { GridRoomDigest } from "../../../../../../src/browser/lib/grid-key.ts"

const SPAWNED: HubRoom = {
  number: 2,
  port: 7002,
  name: "架空の間",
  url: "http://127.0.0.1:7002/?t=fake-room-token",
  place: "fake-tree",
  detail: "架空の間 ・ fake-tree ・ 7002",
  owner: { kind: "spawned", child: 1, worktree: "fake-tree" },
}

const EXTERNAL: HubRoom = { ...SPAWNED, owner: { kind: "external" } }

const LIST_OTHER: HubView = { view: "list", room: 7001 }

const DIGEST: GridRoomDigest = {
  speaker: "架空の精霊",
  faceUrl: "http://127.0.0.1:7002/character/fake/face.png",
  progress: {
    kind: "shown",
    segments: ["done", "current", "upcoming"],
    position: "2/3",
    headLabel: "架空のフェーズ",
    elapsed: "経過 12秒",
    estimate: "あと1〜2分",
  },
  latestSpeech: "架空のセリフ",
}

const WORKING: RoomStatusEntry = { status: "working", endedWhileCollapsed: false }

function viewOf(
  overrides: {
    readonly room?: HubRoom
    readonly view?: HubView | "no-room"
    readonly entry?: RoomStatusEntry
    readonly digest?: GridRoomDigest
  } = {},
): ReturnType<typeof roomRowViewOf> {
  return roomRowViewOf({
    room: overrides.room ?? SPAWNED,
    view: overrides.view ?? LIST_OTHER,
    entry: overrides.entry ?? WORKING,
    digest: overrides.digest ?? DIGEST,
    worktreeState: "+3 −1 · 未コミット 2",
  })
}

function withProgress(progress: GridRoomDigest["progress"]): GridRoomDigest {
  return { ...DIGEST, progress }
}

describe("roomRowViewOf の時間と案内", () => {
  it("時間は見込みがあれば見込み、無ければ経過の字のまま出し、案内には両方を「・」でつないだ全文を入れる", () => {
    const withEstimate = viewOf()
    const elapsedOnly = viewOf({
      digest: withProgress({
        kind: "shown",
        segments: ["current"],
        headLabel: "架空のフェーズ",
        elapsed: "経過 12秒",
      }),
    })

    expect(withEstimate.progress).toMatchObject({ kind: "shown", time: "あと1〜2分" })
    expect(withEstimate.tooltip).toContain("経過 12秒・あと1〜2分")
    expect(elapsedOnly.progress).toMatchObject({ kind: "shown", time: "経過 12秒" })
    expect(elapsedOnly.tooltip).toContain("経過 12秒")
    expect(elapsedOnly.tooltip).not.toContain("経過 12秒・")
  })

  it("案内は話し手と作業ツリーの様子を含み、外の部屋の注は外の部屋だけに入る", () => {
    const spawned = viewOf()
    const external = viewOf({ room: EXTERNAL })

    expect(spawned.tooltip).toContain("架空の精霊")
    expect(spawned.tooltip).toContain("+3 −1 · 未コミット 2")
    expect(spawned.tooltip).not.toContain("ハブが起こしていない部屋")
    expect(external.tooltip).toContain("ハブが起こしていない部屋")
  })
})

describe("roomRowViewOf の吹き出し", () => {
  it("一覧でほかの部屋を選んでいるときだけ最新のセリフを持つ", () => {
    expect(viewOf().speech).toBe("架空のセリフ")
    expect(viewOf({ view: { view: "grid", room: 7001 } }).speech).toBeUndefined()
    expect(viewOf({ view: { view: "list", room: 7002 } }).speech).toBeUndefined()
    expect(viewOf({ digest: { ...DIGEST, latestSpeech: undefined } }).speech).toBeUndefined()
  })
})

describe("roomRowViewOf の進行", () => {
  it("位置は部屋の字があればそのまま、無ければ状態の語の記号で埋め、状態を出さない部屋は空にする", () => {
    const noPosition = withProgress({
      kind: "shown",
      segments: ["current"],
      headLabel: "架空のフェーズ",
      elapsed: "経過 12秒",
    })

    expect(viewOf().progress).toMatchObject({ position: "2/3", phase: "架空のフェーズ" })
    expect(viewOf({ digest: noPosition }).progress).toMatchObject({ position: "…" })
    expect(
      viewOf({ digest: noPosition, entry: { status: "done", endedWhileCollapsed: false } })
        .progress,
    ).toMatchObject({ position: "" })
  })

  it("部屋が帯を出していなければ進行を出さない", () => {
    expect(viewOf({ digest: withProgress({ kind: "none" }) }).progress).toEqual({ kind: "none" })
  })
})

describe("roomRowViewOf の顔・状態・開いているか", () => {
  it("顔は様子の未着では URL も alt も持たず、届けば顔の URL と話し手の alt を持つ", () => {
    const pending = roomRowViewOf({
      room: SPAWNED,
      view: LIST_OTHER,
      worktreeState: "",
    })

    expect(pending.face).toEqual({})
    expect(viewOf().face).toEqual({
      url: "http://127.0.0.1:7002/character/fake/face.png",
      alt: "架空の精霊",
    })
  })

  it("完了は開いていないあいだに届いたときだけ出す", () => {
    expect(viewOf({ entry: { status: "done", endedWhileCollapsed: false } }).status).toBe("hidden")
    expect(viewOf({ entry: { status: "done", endedWhileCollapsed: true } }).status).toBe("done")
  })

  it("一覧か全面でその部屋を開いているときだけ開いている", () => {
    expect(viewOf({ view: { view: "list", room: 7002 } }).opened).toBe(true)
    expect(viewOf({ view: { view: "full", room: 7002 } }).opened).toBe(true)
    expect(viewOf({ view: { view: "grid", room: 7002 } }).opened).toBe(false)
    expect(viewOf().opened).toBe(false)
    expect(viewOf({ view: "no-room" }).opened).toBe(false)
  })
})
