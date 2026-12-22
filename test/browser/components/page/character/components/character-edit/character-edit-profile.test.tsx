import { fireEvent, screen, waitFor } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { REMEMBERED_SECTION_HEADING } from "../../../../../../../src/shared/character-pack/persona-section.ts"
import { characterPackEntry } from "../../../../../../fixture/character.ts"
import { typedElement } from "../../../../../../typed-element.ts"
import {
  FIXTURE_CHARACTER,
  profileEditDialog,
  renderCharacterEdit,
  setUpCharacterEditScreen,
} from "./character-edit-screen.tsx"

// 家族の絵文字（ZWJ 列。UTF-16 で 11 単位・書記素で 1 字）。
const FAMILY = [0x1f468, 0x1f469, 0x1f467, 0x1f466]
  .map((codePoint) => String.fromCodePoint(codePoint))
  .join(String.fromCodePoint(0x200d))

describe("CharacterEdit の名前と人格", () => {
  setUpCharacterEditScreen()

  // 名前と自己紹介文を設定するダイアログ（docs/architecture/screen-design/character-screen.md「名乗り」）。
  describe("名前と自己紹介文を設定する", () => {
    it("押すと、いまの名前とひとことを入れたダイアログを開く", () => {
      renderCharacterEdit({ ...FIXTURE_CHARACTER, name: "架空の精霊", tagline: "気ままな相棒" })

      fireEvent.click(screen.getByRole("button", { name: "名前と自己紹介文を設定する" }))

      expect(profileEditDialog()?.hasAttribute("open")).toBe(true)
      expect(
        typedElement(screen.getByLabelText("名前"), HTMLInputElement, "名前の入力欄").value,
      ).toBe("架空の精霊")
      expect(
        typedElement(screen.getByLabelText("自己紹介文"), HTMLInputElement, "自己紹介文の入力欄")
          .value,
      ).toBe("気ままな相棒")
    })

    it("名前とひとことを書き換えて保存すると、characterPack.setProfile を1回送って閉じる", () => {
      const calls: unknown[] = []
      renderCharacterEdit(
        { ...FIXTURE_CHARACTER, name: "架空の精霊", tagline: "気ままな相棒" },
        (command) => calls.push(command),
      )

      fireEvent.click(screen.getByRole("button", { name: "名前と自己紹介文を設定する" }))
      fireEvent.change(screen.getByLabelText("名前"), { target: { value: "新しい名前" } })
      fireEvent.change(screen.getByLabelText("自己紹介文"), {
        target: { value: "新しいひとこと" },
      })
      fireEvent.click(screen.getByRole("button", { name: "保存する" }))

      expect(calls).toEqual([
        {
          procedure: "characterPack.setProfile",
          pack: "fictional",
          name: "新しい名前",
          tagline: "新しいひとこと",
        },
      ])
      expect(profileEditDialog()).toBeNull()
    })

    it("a を 96 字打ったあとの家族の絵文字は割れず、そのまま characterPack.setProfile へ渡る", () => {
      const calls: unknown[] = []
      renderCharacterEdit(FIXTURE_CHARACTER, (command) => calls.push(command))
      const name = `${"a".repeat(96)}${FAMILY.repeat(4)}`

      fireEvent.click(screen.getByRole("button", { name: "名前と自己紹介文を設定する" }))
      fireEvent.change(screen.getByLabelText("名前"), { target: { value: name } })
      fireEvent.click(screen.getByRole("button", { name: "保存する" }))

      expect(calls).toEqual([
        expect.objectContaining({ procedure: "characterPack.setProfile", name }),
      ])
    })

    it("100 書記素を超えた名前は、いまの字数を出して「保存する」を塞ぎ、何も送らない", () => {
      const calls: unknown[] = []
      renderCharacterEdit(FIXTURE_CHARACTER, (command) => calls.push(command))

      fireEvent.click(screen.getByRole("button", { name: "名前と自己紹介文を設定する" }))
      fireEvent.change(screen.getByLabelText("名前"), {
        target: { value: `${"a".repeat(96)}${FAMILY.repeat(5)}` },
      })
      const save = screen.getByRole("button", { name: "保存する" })
      fireEvent.click(save)

      expect(screen.getByText("100字まで（いま 101 字）")).toBeDefined()
      expect(save.getAttribute("aria-disabled")).toBe("true")
      expect(calls).toEqual([])
      expect(profileEditDialog()).not.toBeNull()
    })

    it("「キャンセル」で閉じ、何も送らない", () => {
      const calls: unknown[] = []
      renderCharacterEdit(FIXTURE_CHARACTER, (command) => calls.push(command))

      fireEvent.click(screen.getByRole("button", { name: "名前と自己紹介文を設定する" }))
      fireEvent.change(screen.getByLabelText("名前"), { target: { value: "触らない名前" } })
      fireEvent.click(screen.getByRole("button", { name: "キャンセル" }))

      expect(calls).toEqual([])
      expect(profileEditDialog()).toBeNull()
    })
  })

  describe("表情の名前を設定する", () => {
    it("いまの名前を入れて開き、書き換えて保存すると全部の表情の名前を1回で送る", () => {
      const calls: unknown[] = []
      renderCharacterEdit(FIXTURE_CHARACTER, (command) => calls.push(command))

      fireEvent.click(screen.getByRole("button", { name: "表情の名前を設定する" }))
      const thinking = typedElement(
        screen.getByLabelText("考え中"),
        HTMLInputElement,
        "考え中の入力欄",
      )
      expect(thinking.value).toBe("作業中")
      fireEvent.change(thinking, { target: { value: "ふむふむ" } })
      fireEvent.click(screen.getByRole("button", { name: "保存する" }))

      expect(calls).toEqual([
        {
          procedure: "characterPack.setExpressionLabels",
          pack: "fictional",
          labels: {
            default: "通常",
            thinking: "ふむふむ",
            proud: "どや顔",
            flustered: "",
            serious: "",
            curious: "",
            sad: "",
            excited: "",
            bored: "",
          },
        },
      ])
      expect(document.querySelector('dialog[aria-label="表情の名前を設定する"]')).toBeNull()
    })
  })

  describe("プロフィールを設定する", () => {
    const PACKS = [
      characterPackEntry("fictional", "架空の精霊", { inUse: true, personaBody: "# 人格\n\n本文" }),
    ]

    function personaDialog(): Element | null {
      return document.querySelector('dialog[aria-label="プロフィールを設定する"]')
    }

    it("押すと、いまの本文を入れたダイアログを開く", () => {
      renderCharacterEdit(FIXTURE_CHARACTER, () => {}, PACKS)

      fireEvent.click(screen.getByRole("button", { name: "プロフィールを設定する" }))

      expect(personaDialog()?.hasAttribute("open")).toBe(true)
      expect(
        typedElement(screen.getByLabelText("本文"), HTMLTextAreaElement, "本文の入力欄").value,
      ).toBe("# 人格\n\n本文")
    })

    it("書き換えて保存すると、characterPack.setPersona を1回送り、返りを待って閉じる", async () => {
      const calls: unknown[] = []
      let reply: () => void = () => {}
      renderCharacterEdit(
        FIXTURE_CHARACTER,
        (command) => {
          calls.push(command)
          return new Promise<void>((resolve) => {
            reply = resolve
          })
        },
        PACKS,
      )

      fireEvent.click(screen.getByRole("button", { name: "プロフィールを設定する" }))
      fireEvent.change(screen.getByLabelText("本文"), { target: { value: "新しい人格" } })
      fireEvent.click(screen.getByRole("button", { name: "保存する" }))

      expect(calls).toEqual([
        { procedure: "characterPack.setPersona", pack: "fictional", persona: "新しい人格" },
      ])
      // 返る前に閉じると、流し直し前の古い本文で開き直せてしまう。
      expect(personaDialog()).not.toBeNull()

      reply()
      await waitFor(() => {
        expect(personaDialog()).toBeNull()
      })
    })

    it("保存が断られたら閉じない", async () => {
      const calls: unknown[] = []
      renderCharacterEdit(
        FIXTURE_CHARACTER,
        (command) => {
          calls.push(command)
          return Promise.reject(new Error("断られた"))
        },
        PACKS,
      )

      fireEvent.click(screen.getByRole("button", { name: "プロフィールを設定する" }))
      fireEvent.click(screen.getByRole("button", { name: "保存する" }))

      await waitFor(() => {
        expect(calls).toHaveLength(1)
      })
      expect(personaDialog()).not.toBeNull()
    })

    it("覚えたことの節の見出しと同じ行を打つと、理由を出して「保存する」を塞ぎ、何も送らない", () => {
      const calls: unknown[] = []
      renderCharacterEdit(FIXTURE_CHARACTER, (command) => calls.push(command), PACKS)

      fireEvent.click(screen.getByRole("button", { name: "プロフィールを設定する" }))
      fireEvent.change(screen.getByLabelText("本文"), {
        target: { value: `口調の説明\n\n${REMEMBERED_SECTION_HEADING}\n\n続き` },
      })
      const save = screen.getByRole("button", { name: "保存する" })
      fireEvent.click(save)

      expect(screen.getByText(/覚えたことの節の見出し/u)).toBeDefined()
      expect(save.getAttribute("aria-disabled")).toBe("true")
      expect(calls).toEqual([])
      expect(personaDialog()).not.toBeNull()
    })

    it("「キャンセル」で閉じ、何も送らない", () => {
      const calls: unknown[] = []
      renderCharacterEdit(FIXTURE_CHARACTER, (command) => calls.push(command), PACKS)

      fireEvent.click(screen.getByRole("button", { name: "プロフィールを設定する" }))
      fireEvent.change(screen.getByLabelText("本文"), { target: { value: "触らない" } })
      fireEvent.click(screen.getByRole("button", { name: "キャンセル" }))

      expect(calls).toEqual([])
      expect(personaDialog()).toBeNull()
    })
  })

  it("画面から変えられないパックでは、名前・表情の名前・プロフィールの設定の口を出さない", () => {
    renderCharacterEdit({ ...FIXTURE_CHARACTER, editable: false })

    for (const name of [
      "名前と自己紹介文を設定する",
      "表情の名前を設定する",
      "プロフィールを設定する",
    ]) {
      expect(screen.queryByRole("button", { name })).toBeNull()
    }
  })
})
