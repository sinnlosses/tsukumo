import { describe, expect, test } from "vitest"

import {
  foldGridPresence,
  foldViewPresence,
  type GridPageEvent,
  type GridPresence,
  INITIAL_GRID_PRESENCE,
  INITIAL_VIEW_WATCH,
  type ViewWatch,
} from "../../../scripts/grid/grid-presence.ts"
import type { ViewPresence } from "../../../src/server/host/core/host.ts"

const LOADED = { kind: "loaded" } satisfies GridPageEvent

function left(load: number, at: number, hiddenForMs = 0): GridPageEvent {
  return { kind: "left", load, hiddenForMs, at }
}

function tick(at: number): GridPageEvent {
  return { kind: "tick", at }
}

/** 初期値から事象を順に畳み、最後の事象で閉じたかを返す。 */
function closedAfter(events: readonly GridPageEvent[]): boolean {
  return events.reduce<{ readonly presence: GridPresence; readonly closed: boolean }>(
    (state, event) => foldGridPresence(state.presence, event),
    { presence: INITIAL_GRID_PRESENCE, closed: false },
  ).closed
}

describe("foldGridPresence", () => {
  test("最初の読み込みが来るまでは閉じない（その前に届いた番号 1 の別れも数えない）", () => {
    expect(closedAfter([tick(60_000)])).toBe(false)
    expect(closedAfter([left(1, 0), tick(60_000)])).toBe(false)
  })

  test("開いている読み込みが1つなら、その別れから 5 秒で閉じ、5 秒より前は閉じない", () => {
    expect(closedAfter([LOADED, left(1, 1_000), tick(5_999)])).toBe(false)
    expect(closedAfter([LOADED, left(1, 1_000), tick(6_000)])).toBe(true)
  })

  test("ほかの読み込みが開いていれば閉じない（再読み込みで新しいページの要求が先に届く順）", () => {
    expect(closedAfter([LOADED, LOADED, left(1, 0), tick(60_000)])).toBe(false)
  })

  test("2つの読み込みのうち新しいほうの別れでは閉じず、両方の別れの最後から 5 秒で閉じる", () => {
    expect(closedAfter([LOADED, LOADED, left(2, 0), tick(60_000)])).toBe(false)
    expect(closedAfter([LOADED, LOADED, left(2, 0), left(1, 1_000), tick(5_999)])).toBe(false)
    expect(closedAfter([LOADED, LOADED, left(2, 0), left(1, 1_000), tick(6_000)])).toBe(true)
  })

  test("別れのあと猶予のうちに読み込みが来れば取り消す（別れが先に届く順の再読み込み）", () => {
    expect(closedAfter([LOADED, left(1, 0), LOADED, tick(60_000)])).toBe(false)
  })

  test("隠れて 1 秒を超えていたページの別れは数えず、ちょうど 1 秒は数える", () => {
    expect(closedAfter([LOADED, left(1, 0, 1_001), tick(60_000)])).toBe(false)
    expect(closedAfter([LOADED, left(1, 0, 1_000), tick(5_000)])).toBe(true)
  })
})

const SHOWN = { kind: "shown" } satisfies ViewPresence
const GONE = { kind: "gone" } satisfies ViewPresence
const CHECK_FAILED = { kind: "failed", reason: "タブ一覧を読めない" } satisfies ViewPresence

/** 初期値から問い合わせの答えを順に畳み、最後の答えで閉じたかを返す。 */
function viewClosedAfter(answers: readonly ViewPresence[]): boolean {
  return answers.reduce<{ readonly watch: ViewWatch; readonly closed: boolean }>(
    (state, presence) => foldViewPresence(state.watch, presence),
    { watch: INITIAL_VIEW_WATCH, closed: false },
  ).closed
}

describe("foldViewPresence", () => {
  test("無いという答え1回では閉じず、2回続けば閉じる", () => {
    expect(viewClosedAfter([GONE])).toBe(false)
    expect(viewClosedAfter([GONE, GONE])).toBe(true)
  })

  test("あいだに有るという答えが挟まれば、続いた回数を数え直す", () => {
    expect(viewClosedAfter([GONE, SHOWN, GONE])).toBe(false)
  })

  test("問い合わせの失敗は何回続いても閉じない", () => {
    expect(viewClosedAfter([CHECK_FAILED, CHECK_FAILED, CHECK_FAILED, CHECK_FAILED])).toBe(false)
  })

  test("失敗を挟んだ2回の無いは続いたとみなして閉じる", () => {
    expect(viewClosedAfter([GONE, CHECK_FAILED, GONE])).toBe(true)
  })
})
