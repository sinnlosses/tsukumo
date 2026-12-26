import { describe, expect, it } from "vitest"

import {
  awaitingCount,
  type HubPageInput,
  type HubPageState,
  hubTabTitle,
  initialHubPage,
  reduceHubPage,
  type RoomStatusEntry,
  shownRoomStatus,
} from "../../../../../../src/browser/components/page/hub/domain/hub-page.ts"
import type { HubView } from "../../../../../../src/browser/components/page/hub/domain/hub-view.ts"
import type { GridRoomDigest } from "../../../../../../src/browser/lib/grid-key.ts"
import type { RoomStatus } from "../../../../../../src/shared/session/conversation-moment.ts"

const PORTS = [7001, 7002, 7003]

const DIGEST: GridRoomDigest = {
  speaker: "架空の精霊",
  progress: { kind: "none" },
  latestSpeech: "架空のセリフ",
}

function entry(status: RoomStatus, endedWhileCollapsed = false): RoomStatusEntry {
  return { status, endedWhileCollapsed }
}

function pageAt(
  view: HubView | "unset",
  statuses: readonly (readonly [number, RoomStatusEntry])[] = [],
): HubPageState {
  return initialHubPage(view, new Map(statuses))
}

function reduceAll(state: HubPageState, inputs: readonly HubPageInput[]): HubPageState {
  return inputs.reduce((current, input) => reduceHubPage(current, input, PORTS), state)
}

describe("initialHubPage", () => {
  it("覚えた表示が開いた表示なら、その部屋の未読を外して始める", () => {
    const page = pageAt({ view: "list", room: 7002 }, [
      [7002, entry("done", true)],
      [7003, entry("done", true)],
    ])

    expect(page.statuses.get(7002)).toEqual(entry("done"))
    expect(page.statuses.get(7003)).toEqual(entry("done", true))
    expect(page.focus).toEqual({ to: "none" })
  })
})

describe("reduceHubPage の表示", () => {
  it("覚えた表示が無いときは、格子と先頭の部屋から遷移する", () => {
    const page = reduceHubPage(pageAt("unset"), { kind: "page-toggle" }, PORTS)

    expect(page.view).toEqual({ view: "list", room: 7001 })
  })

  it("変わらない入力は状態をそのまま返し、フォーカスを求め直さない", () => {
    const page = pageAt({ view: "grid", room: 7001 })

    expect(reduceHubPage(page, { kind: "close" }, PORTS)).toBe(page)
  })

  it("開いた部屋を既読にし、中継の整った部屋ならフォーカスをその部屋へ求める", () => {
    const page = reduceAll(pageAt({ view: "grid", room: 7001 }, [[7002, entry("done", true)]]), [
      { kind: "room-ready", port: 7002 },
      { kind: "row", port: 7002 },
    ])

    expect(page.view).toEqual({ view: "list", room: 7002 })
    expect(page.statuses.get(7002)).toEqual(entry("done"))
    expect(page.focus).toEqual({ to: "room", port: 7002 })
  })

  it("中継の整っていない部屋を開いたら、フォーカスは格子のページに残す", () => {
    const page = reduceHubPage(
      pageAt({ view: "grid", room: 7001 }),
      { kind: "row", port: 7003 },
      PORTS,
    )

    expect(page.focus).toEqual({ to: "grid" })
  })

  it("同じ部屋へ入り直すたびにフォーカスの求めを新しい値にする", () => {
    const opened = reduceAll(pageAt({ view: "grid", room: 7001 }), [
      { kind: "room-ready", port: 7002 },
      { kind: "row", port: 7002 },
    ])

    const again = reduceHubPage(opened, { kind: "row", port: 7002 }, PORTS)

    expect(again.focus).toEqual(opened.focus)
    expect(again.focus).not.toBe(opened.focus)
  })

  it("格子へ戻るとフォーカスを格子のページへ求める", () => {
    const page = reduceHubPage(pageAt({ view: "full", room: 7002 }), { kind: "close" }, PORTS)

    expect(page.view).toEqual({ view: "grid", room: 7002 })
    expect(page.focus).toEqual({ to: "grid" })
  })

  it("並びに無い部屋を覚えていたら、格子と先頭の部屋に合わせてから遷移する", () => {
    const page = reduceHubPage(pageAt({ view: "full", room: 9999 }), { kind: "expand" }, PORTS)

    expect(page.view).toEqual({ view: "full", room: 9999 })
    expect(reduceHubPage(page, { kind: "page-toggle" }, PORTS).view).toEqual({
      view: "list",
      room: 7001,
    })
  })

  it("部屋が0件なら表示の入力を捨てる", () => {
    const page = pageAt("unset")

    expect(reduceHubPage(page, { kind: "page-toggle" }, [])).toBe(page)
    expect(reduceHubPage(page, { kind: "digit", digit: 1 }, [])).toBe(page)
  })
})

describe("reduceHubPage の数字と答え待ち", () => {
  it("数字 n は n 番目の部屋を開き、0 は格子へ戻す", () => {
    const opened = reduceHubPage(
      pageAt({ view: "grid", room: 7001 }),
      { kind: "digit", digit: 3 },
      PORTS,
    )

    expect(opened.view).toEqual({ view: "list", room: 7003 })
    expect(reduceHubPage(opened, { kind: "digit", digit: 0 }, PORTS).view).toEqual({
      view: "grid",
      room: 7003,
    })
  })

  it("並びより大きい数字は何もしない", () => {
    const page = pageAt({ view: "grid", room: 7001 })

    expect(reduceHubPage(page, { kind: "digit", digit: 4 }, PORTS)).toBe(page)
  })

  it.each([
    ["次の部屋", { view: "list", room: 7001 }, { view: "list", room: 7003 }],
    ["最後の次は最初の部屋", { view: "full", room: 7003 }, { view: "full", room: 7001 }],
    ["格子のあいだは一覧で", { view: "grid", room: 7001 }, { view: "list", room: 7003 }],
  ] as const)("答え待ちへ移ると、並びの順で選んでいる部屋の%sを開く", (_, from, expected) => {
    const page = reduceHubPage(
      pageAt(from, [
        [7001, entry("awaiting-answer")],
        [7003, entry("awaiting-answer")],
      ]),
      { kind: "jump-awaiting" },
      PORTS,
    )

    expect(page.view).toEqual(expected)
  })

  it("答え待ちが選んでいる部屋だけなら、その部屋に入り直す", () => {
    const page = reduceHubPage(
      pageAt({ view: "list", room: 7002 }, [[7002, entry("awaiting-answer")]]),
      { kind: "jump-awaiting" },
      PORTS,
    )

    expect(page.view).toEqual({ view: "list", room: 7002 })
    expect(page.focus).toEqual({ to: "grid" })
  })

  it("答え待ちが無ければ何もしない", () => {
    const page = pageAt({ view: "grid", room: 7001 }, [[7002, entry("working")]])

    expect(reduceHubPage(page, { kind: "jump-awaiting" }, PORTS)).toBe(page)
  })
})

describe("reduceHubPage の状態の語", () => {
  it.each([
    ["格子のあいだ", { view: "grid", room: 7002 }, true],
    ["別の部屋を選んでいるあいだ", { view: "list", room: 7001 }, true],
    ["その部屋を開いているあいだ", { view: "list", room: 7002 }, false],
  ] as const)("作業中から完了へ替わったとき、%sなら未読を立てるかが %s", (_, view, expected) => {
    const page = reduceAll(pageAt(view), [
      { kind: "room-status", port: 7002, status: "working" },
      { kind: "room-status", port: 7002, status: "done" },
    ])

    expect(page.statuses.get(7002)).toEqual(entry("done", expected))
  })

  it("同じ語が届き直しても状態を変えない", () => {
    const page = pageAt({ view: "grid", room: 7001 }, [[7002, entry("done", true)]])

    expect(reduceHubPage(page, { kind: "room-status", port: 7002, status: "done" }, PORTS)).toBe(
      page,
    )
  })

  it("初めの語が完了なら未読を立てない", () => {
    const page = reduceHubPage(
      pageAt({ view: "grid", room: 7001 }),
      { kind: "room-status", port: 7002, status: "done" },
      PORTS,
    )

    expect(page.statuses.get(7002)).toEqual(entry("done"))
  })

  it("様子は port ごとに差し替え、状態の語の Map は替えない", () => {
    const page = pageAt({ view: "grid", room: 7001 })

    const next = reduceHubPage(page, { kind: "room-digest", port: 7002, digest: DIGEST }, PORTS)

    expect(next.digests.get(7002)).toEqual(DIGEST)
    expect(next.statuses).toBe(page.statuses)
  })
})

describe("reduceHubPage の吹き出しの開閉", () => {
  const OPEN = {
    kind: "speech-expanded",
    port: 7002,
    speech: "架空のセリフ",
    expanded: true,
  } as const

  it("speech-expanded で開いた部屋のセリフを持ち、expanded が偽なら外す", () => {
    const opened = reduceAll(pageAt({ view: "list", room: 7001 }), [OPEN])
    const closed = reduceHubPage(opened, { ...OPEN, expanded: false }, PORTS)

    expect(opened.openedSpeeches.get(7002)).toBe("架空のセリフ")
    expect(closed.openedSpeeches.has(7002)).toBe(false)
  })

  it("開いている部屋に別のセリフの様子が届くと畳む", () => {
    const opened = reduceAll(pageAt({ view: "list", room: 7001 }), [OPEN])

    const next = reduceHubPage(
      opened,
      { kind: "room-digest", port: 7002, digest: { ...DIGEST, latestSpeech: "別の架空のセリフ" } },
      PORTS,
    )

    expect(next.openedSpeeches.has(7002)).toBe(false)
  })

  it("同じセリフの様子が届き直しても開いたまま", () => {
    const opened = reduceAll(pageAt({ view: "list", room: 7001 }), [OPEN])

    const next = reduceHubPage(opened, { kind: "room-digest", port: 7002, digest: DIGEST }, PORTS)

    expect(next.openedSpeeches.get(7002)).toBe("架空のセリフ")
  })

  it("ほかの部屋の様子は開いた部屋に触れない", () => {
    const opened = reduceAll(pageAt({ view: "list", room: 7001 }), [OPEN])

    const next = reduceHubPage(
      opened,
      { kind: "room-digest", port: 7003, digest: { ...DIGEST, latestSpeech: "別の架空のセリフ" } },
      PORTS,
    )

    expect(next.openedSpeeches.get(7002)).toBe("架空のセリフ")
    expect(next.view).toEqual({ view: "list", room: 7001 })
  })
})

describe("shownRoomStatus", () => {
  it.each([
    [undefined, "hidden"],
    [entry("none"), "hidden"],
    [entry("working"), "working"],
    [entry("awaiting-answer"), "awaiting-answer"],
    [entry("failed"), "failed"],
    [entry("done"), "hidden"],
    [entry("done", true), "done"],
    [entry("stopped"), "hidden"],
    [entry("stopped", true), "stopped"],
  ] as const)("%o は %s", (given, expected) => {
    expect(shownRoomStatus(given)).toBe(expected)
  })
})

describe("awaitingCount / hubTabTitle", () => {
  it("並びに無い部屋の答え待ちは数えない", () => {
    const statuses = new Map([
      [7001, entry("awaiting-answer")],
      [7003, entry("awaiting-answer")],
      [9999, entry("awaiting-answer")],
    ])

    expect(awaitingCount(PORTS, statuses)).toBe(2)
  })

  it("タブの題は答え待ちがあれば「? n · tsukumo-hub」", () => {
    expect(hubTabTitle(0)).toBe("tsukumo-hub")
    expect(hubTabTitle(2)).toBe("? 2 · tsukumo-hub")
  })
})
