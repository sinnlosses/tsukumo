import { describe, expect, expectTypeOf, it, vi } from "vitest"

import {
  GRID_DIGEST_REQUEST_MESSAGE_KIND,
  GRID_JUMP_AWAITING_COMMAND,
  GRID_KEY_MESSAGE_KIND,
  GRID_ROOM_DIGEST_MESSAGE_KIND,
  GRID_ROOM_EXPANDED_MESSAGE_KIND,
  GRID_ROOM_STATUS_MESSAGE_KIND,
  GRID_TOGGLE_MESSAGE_KIND,
  gridDigestRequestOriginOf,
  type GridKeyEvent,
  gridKeyMessage,
  type GridRoomDigest,
  type OptionTapEvent,
  type OptionTapState,
  readOptionDoubleTap,
  toGrid,
  toNamedGrid,
} from "../../../src/browser/lib/grid-key.ts"
import { embedInGrid } from "../grid-parent.ts"

const OPTION_DOUBLE_TAP_MS = 400

function press(code: string, modifiers: Partial<GridKeyEvent> = {}): GridKeyEvent {
  return {
    code,
    metaKey: false,
    ctrlKey: true,
    altKey: true,
    shiftKey: false,
    isComposing: false,
    ...modifiers,
  }
}

describe("gridKeyMessage", () => {
  const digit = (n: number) => ({ kind: GRID_KEY_MESSAGE_KIND, digit: n })

  it("⌃⌥ と数字は、上段でもテンキーでもその数字つきの知らせになる", () => {
    expect(gridKeyMessage(press("Digit1"))).toEqual(digit(1))
    expect(gridKeyMessage(press("Digit0"))).toEqual(digit(0))
    expect(gridKeyMessage(press("Numpad9"))).toEqual(digit(9))
  })

  it("⌃⌥A は digit を持たず command だけを持つ知らせになる（digit だけを読む更新前の格子は数字として扱えない）", () => {
    const jump = gridKeyMessage(press("KeyA"))
    expect(jump).toEqual({ kind: GRID_KEY_MESSAGE_KIND, command: GRID_JUMP_AWAITING_COMMAND })
    expect(jump).not.toHaveProperty("digit")
  })

  it("⌃ だけ・⌥ だけ・⌘ や ⇧ を足した押し方・変換中は読まない", () => {
    for (const code of ["Digit1", "KeyA"]) {
      expect(gridKeyMessage(press(code, { altKey: false }))).toBe("none")
      expect(gridKeyMessage(press(code, { ctrlKey: false }))).toBe("none")
      expect(gridKeyMessage(press(code, { metaKey: true }))).toBe("none")
      expect(gridKeyMessage(press(code, { shiftKey: true }))).toBe("none")
      expect(gridKeyMessage(press(code, { isComposing: true }))).toBe("none")
    }
  })

  it("数字でも ⌃⌥A でもないキーは読まない", () => {
    expect(gridKeyMessage(press("KeyB"))).toBe("none")
    expect(gridKeyMessage(press("Escape"))).toBe("none")
  })
})

describe("readOptionDoubleTap", () => {
  function option(code = "AltLeft", modifiers: Partial<OptionTapEvent> = {}): OptionTapEvent {
    return {
      code,
      metaKey: false,
      ctrlKey: false,
      altKey: true,
      shiftKey: false,
      isComposing: false,
      repeat: false,
      ...modifiers,
    }
  }

  function taps(steps: readonly (readonly [OptionTapEvent, number])[]): boolean[] {
    let state: OptionTapState = {}
    return steps.map(([event, at]) => {
      const result = readOptionDoubleTap(state, event, at)
      state = result.state
      return result.doubleTap
    })
  }

  it("⌥ を間を置かず2回押すと2回目で成立し、3回目は数え直す", () => {
    expect(
      taps([
        [option(), 1000],
        [option("AltRight"), 1000 + OPTION_DOUBLE_TAP_MS],
        [option(), 1100 + OPTION_DOUBLE_TAP_MS],
      ]),
    ).toEqual([false, true, false])
  })

  it("間が空きすぎると成立しない", () => {
    expect(
      taps([
        [option(), 1000],
        [option(), 1001 + OPTION_DOUBLE_TAP_MS],
      ]),
    ).toEqual([false, false])
  })

  it("あいだに別のキーを打つと数え直す（⌥ で記号を打つときに成立しない）", () => {
    expect(
      taps([
        [option(), 1000],
        [option("KeyA"), 1050],
        [option(), 1100],
      ]),
    ).toEqual([false, false, false])
  })

  it("押しっぱなしの繰り返し・ほかの修飾キーとの組み合わせ・変換中は数えない", () => {
    expect(
      taps([
        [option(), 1000],
        [option("AltLeft", { repeat: true }), 1050],
      ]),
    ).toEqual([false, false])
    expect(
      taps([
        [option(), 1000],
        [option("AltLeft", { ctrlKey: true }), 1050],
      ]),
    ).toEqual([false, false])
    expect(
      taps([
        [option(), 1000],
        [option("AltLeft", { isComposing: true }), 1050],
      ]),
    ).toEqual([false, false])
  })
})

describe("toGrid", () => {
  it("格子の iframe の中では、親の window へメッセージをそのまま渡す", () => {
    const grid = embedInGrid()

    toGrid({ kind: GRID_ROOM_STATUS_MESSAGE_KIND, status: "working" })
    toGrid({ kind: GRID_TOGGLE_MESSAGE_KIND })

    expect(grid.received()).toEqual([
      { kind: GRID_ROOM_STATUS_MESSAGE_KIND, status: "working" },
      { kind: GRID_TOGGLE_MESSAGE_KIND },
    ])
  })

  it("iframe の外（親が自分）では何も送らない", () => {
    const postMessage = vi.spyOn(window, "postMessage").mockImplementation(() => {})

    toGrid({ kind: GRID_ROOM_STATUS_MESSAGE_KIND, status: "working" })

    expect(postMessage).not.toHaveBeenCalled()
  })

  it("宛先を名指さないので、一覧の行の様子の封筒は型で受けない", () => {
    expectTypeOf<{
      readonly kind: typeof GRID_ROOM_DIGEST_MESSAGE_KIND
      readonly digest: GridRoomDigest
    }>().not.toExtend<Parameters<typeof toGrid>[0]>()
  })
})

describe("gridDigestRequestOriginOf と toNamedGrid", () => {
  const GRID_ORIGIN = "http://127.0.0.1:7400"
  const REQUEST = { kind: GRID_DIGEST_REQUEST_MESSAGE_KIND }

  it("親の窓から来た 127.0.0.1 の要求のオリジンへだけ、様子を封筒に入れて送る", () => {
    const grid = embedInGrid()
    const origin = gridDigestRequestOriginOf({
      source: grid.parent,
      origin: GRID_ORIGIN,
      data: REQUEST,
    })
    const digest: GridRoomDigest = { speaker: "架空の精霊", progress: { kind: "none" } }

    if (origin === "none") {
      throw new Error("要求を受けなかった")
    }
    toNamedGrid(origin, digest)

    expect(grid.received()).toEqual([{ kind: GRID_ROOM_DIGEST_MESSAGE_KIND, digest }])
    expect(grid.targetOrigins()).toEqual([GRID_ORIGIN])
  })

  it.each([
    ["送り主が親の窓でない", { source: window, origin: GRID_ORIGIN, data: REQUEST }],
    ["種類が違う", { origin: GRID_ORIGIN, data: { kind: GRID_ROOM_EXPANDED_MESSAGE_KIND } }],
    ["オリジンが https の", { origin: "https://127.0.0.1:7400", data: REQUEST }],
    ["オリジンが localhost の", { origin: "http://localhost:7400", data: REQUEST }],
    ["オリジンにポートが無い", { origin: "http://127.0.0.1", data: REQUEST }],
    ["オリジンが別のホストの", { origin: "http://127.0.0.10:7400", data: REQUEST }],
  ] as const)("%s要求は受けない", (_, event) => {
    const grid = embedInGrid()

    expect(gridDigestRequestOriginOf({ source: grid.parent, ...event })).toBe("none")
  })

  it("格子に埋め込まれていない部屋は要求を受けない", () => {
    expect(gridDigestRequestOriginOf({ source: window, origin: GRID_ORIGIN, data: REQUEST })).toBe(
      "none",
    )
  })
})
