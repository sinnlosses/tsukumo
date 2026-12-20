// 部屋の操作の断片のうち、止める・起こし直す前に確認を挟むかの判定を `node:vm` で評価して確かめる。

import { createContext, runInContext } from "node:vm"

import { describe, expect, it } from "vitest"

import { roomActionScript } from "../../../scripts/hub/room-action-script.ts"

/** 断片が読み込みのときに引く器。どの問い合わせにも同じ器を返し、受け手の登録は捨てる。 */
const STUB_ELEMENT = {
  addEventListener: () => undefined,
  querySelector: () => STUB_ELEMENT,
  querySelectorAll: () => [],
}

function load(): (status: string) => unknown {
  const context = createContext({ document: STUB_ELEMENT, setInterval: () => 0 })
  runInContext(roomActionScript({ key: "fakegridkey0000111122223333444455", revision: 1 }), context)
  return (status) => runInContext(`needsRoomConfirm(${JSON.stringify(status)})`, context)
}

describe("needsRoomConfirm", () => {
  it.each(["working", "awaiting-answer"])("%s の部屋は確認を挟む", (status) => {
    expect(load()(status)).toBe(true)
  })

  it.each(["done", "stopped", "failed", "none", "constructor"])("%s の部屋はすぐ送る", (status) => {
    expect(load()(status)).toBe(false)
  })
})
