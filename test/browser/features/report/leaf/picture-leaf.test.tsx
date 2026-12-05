import { cleanup } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { ReportImageSource } from "../../../../../src/shared/report/report-image-markdown.ts"
import {
  newLeafHtml,
  oldLeafHtml,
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
  unshelved: ["/tmp/置けない.png"],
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
    ["棚にある画像（寸法あり）", SHELVED, "/tmp/架空の画面.png", []],
    ["棚にある画像（寸法なし）", SHELVED, "/tmp/別の画面.png", []],
    ["置き場に置けなかった画像（カード）", SHELVED, "/tmp/置けない.png", []],
    ["置き場に置いていない本文（カード）", { kind: "none" }, "/tmp/架空の画面.png", []],
    ["注つき", SHELVED, "/tmp/架空の画面.png", ["左上の `a.ts` の帯", "2 行目のラベル"]],
  ] as const)("%s が旧い描画と一致する", (_, source, path, notes) => {
    const { block, part } = pair(path, notes)

    expect(newLeafHtml(block, part, source)).toBe(oldLeafHtml(block, source))
  })

  it("題が空なら代替テキストは「画面の画像」、畳みは題の包みごと", () => {
    const { block, part } = pair("/tmp/架空の画面.png", [], "", "架空の畳み")
    const fresh = newLeafHtml(block, part, SHELVED)

    expect(fresh).toContain('alt="画面の画像"')
    expect(fresh).toBe(oldLeafHtml(block, SHELVED))
  })

  it("題の行が図の名前になり、画像は同じ字を alt で繰り返さない", () => {
    const { part } = pair("/tmp/架空の画面.png", [])
    const value = { ...PLAIN_LEAF_VALUE, captionNumber: { kind: "figure", ordinal: 1 } } as const

    const view = renderDirectLeaf(part, SHELVED, value)

    const figure = view.getByRole("figure", { name: "図1 架空の画面" })
    expect(figure.querySelector("img")?.getAttribute("alt")).toBe("")
    expect(view.getByRole("button", { name: "この画像を拡大" })).toBeDefined()
  })

  it("画像の src は置き場の経路だけで、置き場に置かないものには付けない", () => {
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
