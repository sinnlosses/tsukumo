// 部屋の行を、ページの状態の代わりに架空の `HubPageModel` を渡して描く。

import { fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, test, vi } from "vitest"

import { RoomRow } from "../../../../../../../src/browser/components/page/hub/components/room-row/room-row.tsx"
import type {
  HubPageInput,
  RoomStatusEntry,
} from "../../../../../../../src/browser/components/page/hub/domain/hub-page.ts"
import type { HubRoom } from "../../../../../../../src/browser/components/page/hub/domain/hub-snapshot.ts"
import type { HubPageModel } from "../../../../../../../src/browser/components/page/hub/hooks/use-hub-page.ts"
import type { MenuSection } from "../../../../../../../src/browser/components/ui/menu/menu.tsx"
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
  readonly view?: HubPageModel["view"]
  readonly opened?: string
  readonly onInput?: (input: HubPageInput) => void
}): HubPageModel {
  return {
    view: input.view ?? { view: "list", room: 7401 },
    statuses: new Map(input.entry === undefined ? [] : [[7402, input.entry]]),
    digests: new Map(input.digest === undefined ? [] : [[7402, input.digest]]),
    openedSpeeches: new Map(input.opened === undefined ? [] : [[7402, input.opened]]),
    keyReady: new Set(input.keyReady === true ? [7402] : []),
    awaiting: 0,
    dialog: { kind: "none" },
    onInput: input.onInput ?? (() => undefined),
    frameRef: () => () => undefined,
  }
}

const MENU: readonly MenuSection[] = [
  {
    kind: "section",
    key: "部屋",
    title: "部屋 room-2",
    items: [{ key: "開く", label: "開く", tone: "default", disabled: false, onSelect: () => {} }],
  },
]

function renderRow(
  room: HubRoom,
  page: HubPageModel,
): { readonly row: HTMLElement; readonly body: HTMLElement } {
  const { container } = render(
    <RoomRow room={room} page={page} worktreeState="" menu={MENU} busy={false} />,
  )
  const row = container.firstElementChild
  if (!(row instanceof HTMLElement)) {
    throw new Error("行の器が無い")
  }
  const body = row.querySelector("button[aria-pressed]")
  if (!(body instanceof HTMLElement)) {
    throw new Error("押せる本体が無い")
  }
  return { row, body }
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

  test("乗せて開く案内を持たず、押せる本体の名前に話し手（顔の alt）と見える時間が入る", () => {
    const { body } = renderRow(SPAWNED, fakePage({ digest: DIGEST }))

    expect(
      screen.getByRole("button", { name: /架空の精霊.*room-2.*あと1〜2分/, pressed: false }),
    ).toBe(body)
    expect(body.getAttribute("aria-describedby")).toBeNull()
  })

  test("部屋が差し色を渡せば行の器に流し、渡さなければ流さない", () => {
    const tinted = renderRow(SPAWNED, fakePage({ digest: { ...DIGEST, accent: "#6fe3cd" } }))

    expect(tinted.row.style.getPropertyValue("--room-accent")).toBe("#6fe3cd")

    const plain = renderRow(SPAWNED, fakePage({ digest: DIGEST }))

    expect(plain.row.style.getPropertyValue("--room-accent")).toBe("")
  })

  test("一覧でほかの部屋を選んでいるあいだ、最新のセリフを吹き出しに出す", () => {
    const { body } = renderRow(SPAWNED, fakePage({ digest: DIGEST }))

    expect(within(body).getByText("架空のセリフ")).toBeDefined()
  })

  test("一覧で選んでいる部屋の本体は押されている", () => {
    const { body } = renderRow(SPAWNED, fakePage({ view: { view: "list", room: 7402 } }))

    expect(body.getAttribute("aria-pressed")).toBe("true")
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

describe("RoomRow の吹き出しの「続き」", () => {
  const originalScrollHeight = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "scrollHeight",
  )
  const originalClientHeight = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "clientHeight",
  )

  function measure(scrollHeight: number, clientHeight: number): void {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        disconnect(): void {}
      },
    )
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
      configurable: true,
      get: () => scrollHeight,
    })
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get: () => clientHeight,
    })
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    for (const [key, original] of [
      ["scrollHeight", originalScrollHeight],
      ["clientHeight", originalClientHeight],
    ] as const) {
      if (original === undefined) {
        Reflect.deleteProperty(HTMLElement.prototype, key)
      } else {
        Object.defineProperty(HTMLElement.prototype, key, original)
      }
    }
  })

  test("溢れるセリフにだけ「続き ▾」が出る", () => {
    measure(40, 28)
    renderRow(SPAWNED, fakePage({ digest: DIGEST }))

    expect(screen.getByRole("button", { name: "続き" }).getAttribute("aria-expanded")).toBe("false")
  })

  test.each([
    ["溢れない", { digest: DIGEST }, [28, 28]],
    ["セリフが無い", { digest: { ...DIGEST, latestSpeech: undefined } }, [40, 28]],
    ["選んだ行", { digest: DIGEST, view: { view: "list", room: 7402 } }, [40, 28]],
    ["格子のあいだ", { digest: DIGEST, view: { view: "grid", room: 7402 } }, [40, 28]],
  ] as const)("%sときは出ない", (_name, page, [scrollHeight, clientHeight]) => {
    measure(scrollHeight, clientHeight)
    renderRow(SPAWNED, fakePage(page))

    expect(screen.queryByRole("button", { name: /続き|たたむ/ })).toBeNull()
  })

  test("押すと speech-expanded だけが渡り、開いた行は「たたむ ▴」と aria-expanded が真になる", () => {
    measure(40, 28)
    const inputs: HubPageInput[] = []
    renderRow(
      SPAWNED,
      fakePage({
        digest: DIGEST,
        onInput: (input) => {
          inputs.push(input)
        },
      }),
    )

    fireEvent.click(screen.getByRole("button", { name: "続き" }))

    expect(inputs).toEqual([
      { kind: "speech-expanded", port: 7402, speech: "架空のセリフ", expanded: true },
    ])
  })

  test("開いた行は「たたむ ▴」で、押すと畳む入力を渡す", () => {
    measure(40, 40)
    const inputs: HubPageInput[] = []
    renderRow(
      SPAWNED,
      fakePage({
        digest: DIGEST,
        opened: "架空のセリフ",
        onInput: (input) => {
          inputs.push(input)
        },
      }),
    )
    const toggle = screen.getByRole("button", { name: "たたむ" })

    expect(toggle.getAttribute("aria-expanded")).toBe("true")
    fireEvent.click(toggle)
    expect(inputs).toEqual([
      { kind: "speech-expanded", port: 7402, speech: "架空のセリフ", expanded: false },
    ])
  })

  test("aria-controls は吹き出しの本文の id を指す", () => {
    measure(40, 28)
    renderRow(SPAWNED, fakePage({ digest: DIGEST }))
    const toggle = screen.getByRole("button", { name: "続き" })
    const target = document.getElementById(toggle.getAttribute("aria-controls") ?? "")

    expect(target?.textContent).toBe("架空のセリフ")
  })

  test("ボタンは押せる本体の子孫でなく行の器の子で、行の入力を渡さない", () => {
    measure(40, 28)
    const inputs: HubPageInput[] = []
    const { row, body } = renderRow(
      SPAWNED,
      fakePage({
        digest: DIGEST,
        onInput: (input) => {
          inputs.push(input)
        },
      }),
    )
    const toggle = screen.getByRole("button", { name: "続き" })

    fireEvent.click(toggle)

    expect(body.contains(toggle)).toBe(false)
    expect(toggle.parentElement).toBe(row)
    expect(inputs.some((input) => input.kind === "row")).toBe(false)
  })

  test("開いた行は溢れの測りが偽でもボタンが残る", () => {
    measure(28, 28)
    renderRow(SPAWNED, fakePage({ digest: DIGEST, opened: "架空のセリフ" }))

    expect(screen.getByRole("button", { name: "たたむ" })).toBeDefined()
  })
})
