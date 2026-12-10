import { cleanup, fireEvent, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import type { ReportImageSource } from "../../../../../src/shared/report/report-image-markdown.ts"
import { PLAIN_LEAF_VALUE, renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"
import { typedElement } from "../../../../typed-element.ts"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

type ShotsPart = Extract<A2uiReportComponent, { readonly component: "Shots" }>

const ITEMS = [
  { path: "/tmp/架空の広い幅.png", label: "架空の広い幅", width: 1400, status: "ok" },
  { path: "/tmp/架空の長い名前.png", label: "架空の長い名前", width: 1400, status: "warn" },
  { path: "/tmp/架空の狭い幅.png", label: "架空の狭い幅", width: 390, status: "ng" },
] as const satisfies ShotsPart["items"]

const SHELVED: ReportImageSource = {
  kind: "shelved",
  toolUseId: "toolu_1",
  sizes: ITEMS.map((item) => ({ path: item.path, width: item.width, height: 900 })),
  unshelved: [],
}

function drawn() {
  const part: ShotsPart = {
    id: "sh",
    component: "Shots",
    title: "架空の画面の3場面",
    items: [...ITEMS],
    fold: "",
    aside: "",
  }
  const { container } = renderDirectLeaf(part, SHELVED, {
    ...PLAIN_LEAF_VALUE,
    captionNumber: { kind: "figure", ordinal: 2 },
  })
  return { container, items: within(container).getAllByRole("listitem") }
}

describe("ShotsLeaf", () => {
  it("場面の数だけ項目を書いた順に並べ、画像の代わりの文を場面の名前にする", () => {
    const { items } = drawn()

    expect(items.map((item) => item.querySelector("img")?.alt)).toEqual([
      "架空の広い幅",
      "架空の長い名前",
      "架空の狭い幅",
    ])
  })

  it("結果の印は 3 値を記号と読み上げの語で出す", () => {
    const { items } = drawn()

    expect(
      items.map((item) => {
        const mark = within(item).getByRole("img", { name: /^(OK|要注意|NG)$/ })
        return [mark.getAttribute("aria-label"), mark.textContent]
      }),
    ).toEqual([
      ["OK", "✓"],
      ["要注意", "△"],
      ["NG", "✕"],
    ])
  })

  it("場面ごとに名前と撮った幅を出す", () => {
    const { items } = drawn()

    expect(items.map((item) => item.textContent)).toEqual([
      "✓架空の広い幅1400 幅",
      "△架空の長い名前1400 幅",
      "✕架空の狭い幅390 幅",
    ])
  })

  it("題と図の番号が並びの下に付く", () => {
    const { container, items } = drawn()

    const number = within(container).getByText("図2")
    const caption = number.parentElement ?? number
    expect(caption.textContent).toBe("図2架空の画面の3場面")
    expect(items.at(-1)?.compareDocumentPosition(caption)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it("場面を押すと、その場面から開いた拡大を → で次の場面へ送れる", () => {
    const { items } = drawn()

    fireEvent.click(
      within(items[1] ?? document.body).getByRole("button", { name: "この画像を拡大" }),
    )
    const dialog = typedElement(
      document.querySelector("dialog[aria-label='画像の拡大']"),
      HTMLDialogElement,
      "拡大の面",
    )
    const current = (): string | null | undefined =>
      dialog.querySelector("[data-current] img")?.getAttribute("alt")
    expect(current()).toBe("架空の長い名前")

    fireEvent.keyDown(dialog, { key: "ArrowRight" })

    expect(current()).toBe("架空の狭い幅")
  })
})
