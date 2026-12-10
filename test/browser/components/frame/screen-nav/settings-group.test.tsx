import { fireEvent, render, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { ScreenNav } from "../../../../../src/browser/components/frame/screen-nav/screen-nav.tsx"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { EMPTY_NAV_DRAWER_SLOTS } from "../../../nav-drawer-slot.tsx"
import { stubPhoneWidth } from "../../../phone-width.ts"
import { queryClientWrapper } from "../../../query-client.tsx"
import { putSession } from "../../../session-store.ts"
import { dialog, openSettingsFace } from "./workflow-face.tsx"

// 設定の面の中の群。見出しの名前が群の名前として読まれ、注は群の説明になる。探す欄は注には当てない。

let themeStyleElement: HTMLStyleElement | undefined

beforeEach(() => {
  stubPhoneWidth(true)
  // 見た目の面が `:root` の色を読むので、読む先を疑似的に用意する。
  themeStyleElement = document.createElement("style")
  themeStyleElement.textContent = ":root { --ground: #191720; --surface: #221f2b; --ink: #e8e3ea; }"
  document.head.appendChild(themeStyleElement)
})

afterEach(() => {
  themeStyleElement?.remove()
  themeStyleElement = undefined
})

function openFace(face: string): HTMLElement {
  putSession(INITIAL_SESSION_STATE, () => undefined)
  render(<ScreenNav drawer={EMPTY_NAV_DRAWER_SLOTS} />, { wrapper: queryClientWrapper() })
  return openSettingsFace(face)
}

describe("設定の面の群", () => {
  it.each([
    {
      face: "見た目",
      label: "カスタムの色",
      note: "地・領域・字の3色を 16 進で決める",
      rows: ["地の色", "領域の色", "字の色"],
    },
    {
      face: "見た目",
      label: "背景とパネル",
      note: "背景の絵とパネルの重なり方",
      rows: ["背景の暗さ", "パネルのぼかし", "パネルの濃さ"],
    },
    {
      face: "新しいセッション",
      label: "裏方のモデル",
      note: "画面の小さな文を作るモデル。既定のままでよい",
      rows: ["おすすめ", "迎えの一言", "雑談の記憶の整理", "キャラクターの生成"],
    },
    {
      face: "演出",
      label: "話しかける間合い",
      note: "キャラクターが自分から話しかけるまでの間",
      rows: ["待ちの一言", "進み具合の催促"],
    },
  ])("$face の「$label」は見出しの名前で読まれ、注を説明に持ち、行を束ねる", (group) => {
    const face = openFace(group.face)

    const found = within(face).getByRole("group", { name: group.label, description: group.note })

    expect(within(found).getByRole("heading", { level: 3 }).textContent).toBe(group.label)
    for (const row of group.rows) {
      expect(found.textContent).toContain(row)
    }
  })

  it("注にしか無い語で探しても当たらない", () => {
    openFace("見た目")

    fireEvent.change(within(dialog()).getByRole("textbox", { name: "設定を探す" }), {
      target: { value: "既定のまま" },
    })

    expect(within(dialog()).getByText("当たる設定が無い")).toBeInstanceOf(HTMLElement)
  })
})
