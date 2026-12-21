// 部屋の行を、ページの状態の代わりに架空の `HubPageModel` を渡して描く。

import { render, screen, within } from "@testing-library/react"
import { describe, expect, test } from "vitest"

import { RoomRow } from "../../../../../../../src/browser/components/page/hub/components/room-row/room-row.tsx"
import type { RoomStatusEntry } from "../../../../../../../src/browser/components/page/hub/domain/hub-page.ts"
import type { HubRoom } from "../../../../../../../src/browser/components/page/hub/domain/hub-snapshot.ts"
import type { HubPageModel } from "../../../../../../../src/browser/components/page/hub/hooks/use-hub-page.ts"
import type { GridRoomDigest } from "../../../../../../../src/browser/lib/grid-key.ts"

const SPAWNED: HubRoom = {
  number: 2,
  port: 7402,
  name: "room-2",
  url: "http://127.0.0.1:7402/?t=fake-room-token-2",
  place: "fake-tree",
  detail: "room-2 ・ fake-tree ・ 7402",
  owner: { kind: "spawned", child: 2, worktree: "fake-tree" },
}

const EXTERNAL: HubRoom = { ...SPAWNED, owner: { kind: "external" } }

const DIGEST: GridRoomDigest = {
  speaker: "架空の精霊",
  faceUrl: "http://127.0.0.1:7402/character/fake/face.png",
  progress: {
    kind: "shown",
    segments: ["done", "current"],
    position: "2/2",
    headLabel: "架空のフェーズ",
    elapsed: "経過 12秒",
    estimate: "あと1〜2分",
  },
  latestSpeech: "架空のセリフ",
}

function fakePage(input: {
  readonly entry?: RoomStatusEntry
  readonly digest?: GridRoomDigest
  readonly keyReady?: boolean
}): HubPageModel {
  return {
    view: { view: "list", room: 7401 },
    statuses: new Map(input.entry === undefined ? [] : [[7402, input.entry]]),
    digests: new Map(input.digest === undefined ? [] : [[7402, input.digest]]),
    keyReady: new Set(input.keyReady === true ? [7402] : []),
    awaiting: 0,
    onInput: () => undefined,
    frameRef: () => () => undefined,
  }
}

function renderRow(
  room: HubRoom,
  page: HubPageModel,
): { readonly row: HTMLElement; readonly body: HTMLElement } {
  const { container } = render(<RoomRow room={room} page={page} worktreeState="" />)
  const row = container.firstElementChild
  if (!(row instanceof HTMLElement)) {
    throw new Error("行の器が無い")
  }
  return { row, body: screen.getByRole("button", { name: /room-2/, pressed: false }) }
}

describe("RoomRow", () => {
  test("ハブが起こした部屋の番号の札は、中継が整う前の印を持つ", () => {
    const { body } = renderRow(SPAWNED, fakePage({}))
    const number = within(body).getByText("2")

    expect(number.dataset.owner).toBe("spawned")
    expect(number.dataset.keyReady).toBe("false")
  })

  test("外の部屋は番号の札の持ち主で示し、行に「外」の字を出さない", () => {
    const { row, body } = renderRow(EXTERNAL, fakePage({ keyReady: true }))
    const number = within(body).getByText("2")

    expect(number.dataset.owner).toBe("external")
    expect(number.dataset.keyReady).toBe("true")
    expect(row.textContent).not.toContain("外")
  })

  test("顔の alt は話し手で、押せる本体の説明に話し手と時間の全文が入り、見える時間は読み上げない", () => {
    const { body } = renderRow(SPAWNED, fakePage({ digest: DIGEST }))

    expect(within(body).getByRole("img", { name: "架空の精霊" })).toBeDefined()
    expect(
      screen.getByRole("button", {
        name: /room-2/,
        pressed: false,
        description: (description) =>
          description.includes("架空の精霊") && description.includes("経過 12秒・あと1〜2分"),
      }),
    ).toBe(body)
    expect(within(body).getByText("あと1〜2分").getAttribute("aria-hidden")).toBe("true")
  })

  test("一覧でほかの部屋を選んでいるあいだ、最新のセリフを吹き出しに出す", () => {
    const { body } = renderRow(SPAWNED, fakePage({ digest: DIGEST }))

    expect(within(body).getByText("架空のセリフ")).toBeDefined()
  })

  test("⋯ は押せる本体の外にあり、行の器は出す状態の語を data-status に持つ", () => {
    const { row, body } = renderRow(
      SPAWNED,
      fakePage({ entry: { status: "awaiting-answer", endedWhileCollapsed: false } }),
    )

    expect(body.contains(screen.getByRole("button", { name: "room-2の操作" }))).toBe(false)
    expect(row.dataset.status).toBe("awaiting-answer")
  })
})
