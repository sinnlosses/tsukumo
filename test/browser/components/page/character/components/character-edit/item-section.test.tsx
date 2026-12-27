import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { CharacterEdit } from "../../../../../../../src/browser/components/page/character/components/character-edit/character-edit.tsx"
import { MAX_PORTRAIT_BYTES } from "../../../../../../../src/shared/character-pack/portrait-image.ts"
import { MAX_ITEMS, type ItemInfo } from "../../../../../../../src/shared/item/item.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../../src/shared/session/session-state.ts"
import { characterInfo } from "../../../../../../fixture/character.ts"
import { createTestQueryClient } from "../../../../../query-client.tsx"
import { type CommandSpy, type SentCommand, putSession } from "../../../../../session-store.ts"

const FIXTURE_CHARACTER = characterInfo({})

const HAT: ItemInfo = { id: "item-1", name: "ぼうし", url: "/item/item-1.png?v=fictional@1" }
const CUP: ItemInfo = { id: "item-2", name: "コップ", url: "/item/item-2.png?v=fictional@1" }

afterEach(() => {
  cleanup()
  window.location.hash = ""
})

function renderEdit(
  patch: Partial<SessionState>,
  spy: CommandSpy = () => {},
  character: SessionState["character"] = FIXTURE_CHARACTER,
): void {
  putSession({ ...INITIAL_SESSION_STATE, character, ...patch }, spy)
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <CharacterEdit />
    </QueryClientProvider>,
  )
}

function seatSelect(label: string): HTMLElement {
  return screen.getByRole("combobox", { name: `${label}に置くアイテム` })
}

function seatValue(label: string): string {
  return seatSelect(label).textContent
}

function pickSeat(label: string, optionName: string): void {
  const trigger = seatSelect(label)
  fireEvent.click(trigger)
  const listbox = document.getElementById(trigger.getAttribute("aria-controls") ?? "")
  if (listbox === null) {
    throw new Error("席の選択メニューの一覧が開いていない")
  }
  fireEvent.click(within(listbox).getByRole("option", { name: optionName }))
}

describe("アイテムの区画", () => {
  it("3つの席を並べ、置いているアイテムを選択メニューの値にする", () => {
    renderEdit({
      items: [HAT, CUP],
      itemSeats: {
        [FIXTURE_CHARACTER.pack]: { topLeft: HAT, belowLeft: undefined, belowRight: undefined },
      },
    })

    expect(seatValue("左上")).toContain(HAT.name)
    expect(seatValue("キャラの左下")).toContain("置かない")
    expect(seatValue("キャラの右下")).toContain("置かない")
  })

  it("席にアイテムを選ぶと、選んでいるパックの席として送る", () => {
    const sent: SentCommand[] = []
    renderEdit({ items: [HAT, CUP] }, (command) => sent.push(command))

    pickSeat("キャラの左下", CUP.name)

    expect(sent).toEqual([
      { procedure: "item.setSeat", pack: FIXTURE_CHARACTER.pack, seat: "belowLeft", id: CUP.id },
    ])
  })

  it("「置かない」を選ぶと席を空にする", () => {
    const sent: SentCommand[] = []
    renderEdit(
      {
        items: [HAT],
        itemSeats: {
          [FIXTURE_CHARACTER.pack]: { topLeft: HAT, belowLeft: undefined, belowRight: undefined },
        },
      },
      (command) => sent.push(command),
    )

    pickSeat("左上", "置かない")

    expect(sent).toEqual([
      { procedure: "item.clearSeat", pack: FIXTURE_CHARACTER.pack, seat: "topLeft" },
    ])
  })

  it("画面から変えられないパックでも席は選べる", () => {
    const sent: SentCommand[] = []
    renderEdit({ items: [HAT] }, (command) => sent.push(command), {
      ...FIXTURE_CHARACTER,
      editable: false,
    })

    pickSeat("左上", HAT.name)

    expect(sent).toHaveLength(1)
  })

  it("消す前の確かめは、全パックで空になる席の数を言い、消すを押すまで送らない", () => {
    const sent: SentCommand[] = []
    renderEdit(
      {
        items: [HAT, CUP],
        itemSeats: {
          [FIXTURE_CHARACTER.pack]: { topLeft: HAT, belowLeft: undefined, belowRight: undefined },
          "fictional-other": { topLeft: undefined, belowLeft: HAT, belowRight: CUP },
        },
      },
      (command) => sent.push(command),
    )

    fireEvent.click(screen.getByRole("button", { name: "ぼうしを消す" }))

    expect(screen.getByText("置いている 2 つの席が空になります。")).toBeDefined()
    expect(sent).toEqual([])

    fireEvent.click(screen.getByRole("button", { name: "消す" }))

    expect(sent).toEqual([{ procedure: "item.remove", id: HAT.id }])
  })

  it("消す前の確かめで「キャンセル」を押すと何も送らず閉じる", () => {
    const sent: SentCommand[] = []
    renderEdit({ items: [HAT] }, (command) => sent.push(command))

    fireEvent.click(screen.getByRole("button", { name: "ぼうしを消す" }))
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }))

    expect(sent).toEqual([])
    expect(screen.queryByText("どのキャラクターの席にも置いていません。")).toBeNull()
  })

  it("上限まで入っているときは足す口を塞ぎ、理由を title に出す", () => {
    const full = Array.from({ length: MAX_ITEMS }, (_, index) => ({
      id: `item-${String(index + 1)}`,
      name: `品${String(index + 1)}`,
      url: `/item/item-${String(index + 1)}.png?v=fictional@1`,
    }))
    renderEdit({ items: full })

    const add = screen.getByRole("button", { name: "アイテムを足す" })
    expect(add.getAttribute("aria-disabled")).toBe("true")
    expect(add.getAttribute("title")).toContain(String(MAX_ITEMS))
  })

  it("足すダイアログは名前と画像がそろうまで「足す」を押せず、断られたら開いたまま一言を出す", async () => {
    const sent: SentCommand[] = []
    renderEdit({ items: [] }, (command) => {
      sent.push(command)
      return Promise.reject(new Error("refused"))
    })

    fireEvent.click(screen.getByRole("button", { name: "アイテムを足す" }))
    const submit = screen.getByRole("button", { name: "足す" })
    expect(submit.getAttribute("aria-disabled")).toBe("true")

    fireEvent.change(screen.getByLabelText("名前"), { target: { value: "ぼうし" } })
    fireEvent.change(screen.getByLabelText("画像"), {
      target: { files: [new File(["x"], "hat.png", { type: "image/png" })] },
    })
    expect(submit.getAttribute("aria-disabled")).toBeNull()
    fireEvent.click(submit)

    await waitFor(() => {
      expect(screen.getByText(/足せなかった/)).toBeDefined()
    })
    expect(sent).toHaveLength(1)
    expect(sent[0]?.procedure).toBe("item.add")
    expect(sent[0]?.name).toBe("ぼうし")
  })

  it("足すダイアログは「キャンセル」でも Esc でも何も送らず閉じる", () => {
    const sent: SentCommand[] = []
    renderEdit({ items: [] }, (command) => sent.push(command))

    fireEvent.click(screen.getByRole("button", { name: "アイテムを足す" }))
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }))
    expect(screen.queryByRole("button", { name: "足す" })).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "アイテムを足す" }))
    fireEvent.keyDown(document, { key: "Escape" })
    expect(screen.queryByRole("button", { name: "足す" })).toBeNull()

    expect(sent).toEqual([])
  })

  it("足すダイアログで上限を1バイト超える画像を選ぶと、送らずに開いたまま一言を出す", async () => {
    const sent: SentCommand[] = []
    renderEdit({ items: [] }, (command) => sent.push(command))

    fireEvent.click(screen.getByRole("button", { name: "アイテムを足す" }))
    fireEvent.change(screen.getByLabelText("名前"), { target: { value: "ぼうし" } })
    fireEvent.change(screen.getByLabelText("画像"), {
      target: {
        files: [
          new File([new Uint8Array(MAX_PORTRAIT_BYTES + 1)], "hat.png", { type: "image/png" }),
        ],
      },
    })
    fireEvent.click(screen.getByRole("button", { name: "足す" }))

    expect(await screen.findByText(/足せなかった/)).toBeDefined()
    expect(sent).toEqual([])
  })
})
