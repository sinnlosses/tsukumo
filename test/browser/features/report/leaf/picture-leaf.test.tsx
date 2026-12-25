import { cleanup } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import type { ReportImageSource } from "../../../../../src/browser/domain/report/report-image-source.ts"
import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import {
  newLeafHtml,
  PLAIN_LEAF_VALUE,
  renderDirectLeaf,
} from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

const SHELVED: ReportImageSource = {
  kind: "shelved",
  toolUseId: "toolu_1",
  sizes: [{ path: "/tmp/架空の画面.png", width: 640, height: 480 }],
  unshelved: [{ path: "/tmp/置けない.png", cause: "missing" }],
}

function pair(path: string, notes: readonly string[], caption = "架空の画面", fold = "") {
  const fields = { path, caption, notes: [...notes] }
  return {
    block: { kind: "image", ...fields, fold, aside: "" } as const,
    part: { id: "p1", component: "Picture", ...fields, fold, aside: "" } as const,
  }
}

describe("Picture の部品", () => {
  it.each([
    ["寸法を知っている画像は寸法つき", "/tmp/架空の画面.png", ["640", "480"]],
    ["寸法を知らない画像は寸法なし", "/tmp/別の画面.png", [null, null]],
  ] as const)("棚にある画像は img で描き、%s", (_, path, [width, height]) => {
    const image = renderDirectLeaf(pair(path, []).part, SHELVED).container.querySelector("img")

    expect([image?.getAttribute("width"), image?.getAttribute("height")]).toEqual([width, height])
  })

  it.each([
    ["格納先に置けなかった画像", SHELVED, "/tmp/置けない.png"],
    ["格納先に置いていない本文の画像", { kind: "none" }, "/tmp/架空の画面.png"],
  ] as const)("%s は img を描かず「画像を出せない」の札にする", (_, source, path) => {
    const { container } = renderDirectLeaf(pair(path, []).part, source)

    expect(container.querySelector("img")).toBeNull()
    expect(container.textContent).toContain("画像を出せない")
  })

  it.each([
    ["格納先に置けなかった画像", SHELVED, "/tmp/置けない.png", "置けない.png", "ファイルが無い"],
    [
      "格納先に置いていない本文の画像",
      { kind: "none" },
      "/tmp/架空の画面.png",
      "架空の画面.png",
      "起こし直しなどで手放した",
    ],
  ] as const)("%s の札はファイル名と原因を出す", (_, source, path, name, reason) => {
    const view = renderDirectLeaf(pair(path, [], "").part, source)

    const card = view.getByRole("img", {
      name: `画面の画像：画像を出せない（${name}、${reason}）`,
    })
    expect(card.textContent).toBe(`画像を出せない${name}${reason}`)
  })

  it("注は書いた順に番号を振り、inline code を code の要素で描く", () => {
    const { container } = renderDirectLeaf(
      pair("/tmp/架空の画面.png", ["左上の `a.ts` の帯", "2 行目のラベル"]).part,
      SHELVED,
    )
    const notes = [...container.querySelectorAll(".report-image-note-list li")]

    expect(notes.map((note) => note.textContent)).toEqual(["1左上の a.ts の帯", "22 行目のラベル"])
    expect(notes[0]?.querySelector("code")?.textContent).toBe("a.ts")
  })

  it("題が空なら代替テキストは「画面の画像」", () => {
    const { block, part } = pair("/tmp/架空の画面.png", [], "", "架空の畳み")

    expect(newLeafHtml(block, part, SHELVED)).toContain('alt="画面の画像"')
  })

  it("題の行が図の名前になり、画像は同じ字を alt で繰り返さない", () => {
    const { part } = pair("/tmp/架空の画面.png", [])
    const value = { ...PLAIN_LEAF_VALUE, captionNumber: { kind: "figure", ordinal: 1 } } as const

    const view = renderDirectLeaf(part, SHELVED, value)

    const figure = view.getByRole("figure", { name: "図1 架空の画面" })
    expect(figure.querySelector("img")?.getAttribute("alt")).toBe("")
    expect(view.getByRole("button", { name: "この画像を拡大" })).toBeDefined()
  })

  it("画像の src は格納先の経路だけで、格納先に置かないものには付けない", () => {
    const shelved = pair("/tmp/架空の画面.png", [])
    const none = pair("/tmp/架空の画面.png", [])

    expect(newLeafHtml(shelved.block, shelved.part, SHELVED)).toContain("/report-image/toolu_1/")
    expect(newLeafHtml(none.block, none.part, { kind: "none" })).not.toContain("<img")
  })

  it("書いている途中のレポートの画像は「まだ出ない」の札になり、「出せない」の札と見分けが付く", () => {
    const { part } = pair("/tmp/架空の画面.png", [])

    const pending = renderDirectLeaf(part, { kind: "pending" }).container.querySelector(
      'span[role="img"]',
    )
    const missing = renderDirectLeaf(part, { kind: "none" }).container.querySelector(
      'span[role="img"]',
    )

    expect(pending?.classList.contains("report-image-pending")).toBe(true)
    expect(pending?.getAttribute("aria-label")).toBe(
      "画像はまだ出ない（レポートを書き終えると出る）",
    )
    expect(pending?.textContent).toBe("画像はまだ出ないレポートを書き終えると出る")
    expect(missing?.classList.contains("report-image-pending")).toBe(false)
    expect(missing?.textContent).toContain("画像を出せない")
  })
})
