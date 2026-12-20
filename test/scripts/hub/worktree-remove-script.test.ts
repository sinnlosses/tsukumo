// 作業ツリーの削除の断片のうち、ダイアログの部屋の行の組み方を `node:vm` で評価して確かめる。

import { createContext, runInContext } from "node:vm"

import { describe, expect, it } from "vitest"

import { worktreeRemoveScript } from "../../../scripts/hub/worktree-remove-script.ts"
import { ROOM_STATUS_MARKS } from "../../../src/browser/components/page/conversation/domain/room-status.ts"

/** 断片が読み込みのときに引く器。どの問い合わせにも同じ器を返し、受け手の登録は捨てる。 */
const STUB_ELEMENT = {
  addEventListener: () => undefined,
  querySelector: () => STUB_ELEMENT,
  querySelectorAll: () => [],
}

/** 前の断片が持つ `ports`・`roomStatuses`・`roomStatusMarks` を、7401 が答え待ち・7402 が語なしの形で置く。 */
function load(): (rooms: readonly { readonly name: string; readonly port?: number }[]) => unknown {
  const ports = [7401, 7402]
  const context = createContext({
    document: STUB_ELEMENT,
    ports,
    roomStatuses: [
      { status: "awaiting-answer", endedWhileCollapsed: false },
      { status: "none", endedWhileCollapsed: false },
    ],
    roomStatusMarks: ROOM_STATUS_MARKS,
  })
  runInContext(
    worktreeRemoveScript({ key: "fakegridkey0000111122223333444455", revision: 1 }),
    context,
  )
  return (rooms) => runInContext(`removeRoomsRow(${JSON.stringify(rooms)})`, context)
}

describe("removeRoomsRow", () => {
  it.each([
    {
      scene: "状態の語のある部屋は語を添える",
      rooms: [{ name: "藤の間", port: 7401 }],
      expected: { mark: "warn", label: "部屋", detail: "藤の間が答え待ち → 先に止める" },
    },
    {
      scene: "状態の語の無い部屋は名前だけ",
      rooms: [{ name: "桜の間", port: 7402 }],
      expected: { mark: "warn", label: "部屋", detail: "桜の間 → 先に止める" },
    },
    {
      scene: "起動中の行は起動中と添え、部屋と並べる",
      rooms: [{ name: "藤の間", port: 7401 }, { name: "alpha-4" }],
      expected: {
        mark: "warn",
        label: "部屋",
        detail: "藤の間が答え待ち・alpha-4が起動中 → 先に止める",
      },
    },
    {
      scene: "部屋が無ければ動いていない",
      rooms: [],
      expected: { mark: "ok", label: "部屋", detail: "動いていない" },
    },
  ])("$scene", ({ rooms, expected }) => {
    expect(load()(rooms)).toEqual(expected)
  })
})
