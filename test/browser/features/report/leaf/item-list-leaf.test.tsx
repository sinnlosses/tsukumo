import { cleanup, fireEvent, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import { newLeafHtml, renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

type Style = "bullet" | "ordered" | "check" | "flow" | "cards"

type ItemFields = {
  label?: string
  text: string
  done?: boolean
  source?: string
  branch?: string
  branchTone?: "ok" | "warn" | "ng"
}

function items(fields: readonly ItemFields[]) {
  return fields.map((item) => ({
    label: item.label ?? "",
    text: item.text,
    ...(item.done !== undefined && { done: item.done }),
    source: item.source ?? "",
    branch: item.branch ?? "",
    branchTone: item.branchTone ?? ("warn" as const),
  }))
}

function pair(style: Style, fields: readonly ItemFields[], fold = "") {
  const list = items(fields)
  return {
    block: { kind: "list", style, items: list, fold, aside: "" } as const,
    part: { id: "l1", component: "ItemList", style, items: list, fold, aside: "" } as const,
  }
}

function leafHtml(style: Style, fields: readonly ItemFields[], fold = ""): string {
  const { block, part } = pair(style, fields, fold)
  return newLeafHtml(block, part)
}

const MANY = Array.from({ length: 12 }, (_, index) => ({ text: `架空の項目${String(index + 1)}` }))

describe("ItemList の部品", () => {
  it("check は済みを CircleCheck、未了を Circle の線の丸、done の省略を中黒で描く", () => {
    const { container } = renderDirectLeaf(
      pair("check", [
        { text: "架空の済み", done: true },
        { text: "架空の未了", done: false },
        { text: "架空の省略" },
      ]).part,
    )
    const [done, open, omitted] = [...container.querySelectorAll("li")]

    expect(done?.innerHTML).toContain("check-mark-done")
    expect(done?.innerHTML).toContain("lucide-circle-check")
    expect(open?.innerHTML).toContain("check-mark-open")
    expect(omitted?.querySelector("svg")).toBeNull()
    expect(omitted?.querySelector('[aria-hidden="true"]')?.textContent).toBe("•")
  })

  it("名前つきは名前をラベル、説明を説明に置き、名前の無い項目は本文をラベルにする", () => {
    const fresh = leafHtml("bullet", [
      { label: "架空の名前", text: "架空の説明 `b.ts`" },
      { label: "", text: "名前の無い項目" },
    ])

    expect(fresh).toContain("架空の名前")
    expect(fresh).toContain("架空の説明")
    expect(fresh).toContain("名前の無い項目")
    expect(fresh).toContain("astryx-list-item")
    expect(fresh).not.toContain("report-labeled-list")
  })

  it("ordered は番号つきの list で描く", () => {
    const fresh = leafHtml("ordered", [{ text: "架空の一" }, { text: "架空の二" }])

    expect(fresh).toContain('data-list-style="decimal"')
  })

  it("flow は短い流れを横向き、分岐や長いフェーズのある流れを縦向きの Stepper で描く", () => {
    const short = leafHtml("flow", [{ text: "架空の一段目" }, { text: "架空の二段目" }])
    const branched = leafHtml("flow", [
      { text: "架空の一段目" },
      { text: "二段目", branch: "通る" },
    ])
    const long = leafHtml("flow", [{ text: "あ".repeat(60) }, { text: "い" }])

    expect(short).toContain('aria-label="流れ"')
    expect(short).toContain('data-orientation="horizontal"')
    expect(branched).toContain('data-orientation="vertical"')
    expect(long).toContain('data-orientation="vertical"')
  })

  it("flow は器が段の数に足りない幅なら縦に並べ、足りれば横に並べる", () => {
    const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get")
    const orientationAt = (clientWidth: number) => {
      cleanup()
      width.mockReturnValue(clientWidth)
      const { container } = renderDirectLeaf(
        pair("flow", [{ text: "架空の一段目" }, { text: "架空の二段目" }]).part,
      )
      return container.querySelector('[aria-label="流れ"]')?.getAttribute("data-orientation")
    }

    expect(orientationAt(200)).toBe("vertical")
    expect(orientationAt(2000)).toBe("horizontal")
  })

  it("flow の名前が番号そのままなら丸と二重に出さない", () => {
    const { container } = renderDirectLeaf(
      pair("flow", [
        { label: "1", text: "架空の一段目" },
        { label: "甲", text: "架空の二段目" },
      ]).part,
    )

    expect([...container.querySelectorAll("strong")].map((el) => el.textContent)).toEqual(["甲"])
  })

  it("flow の分岐はフェーズの本文の後ろに札で残る", () => {
    const fresh = leafHtml("flow", [
      { label: "名前", text: "架空の一段目", source: "src/a.ts" },
      { text: "架空の二段目", branch: "違反あり → 差し戻し", branchTone: "ng" },
      { text: "三段目", branch: "通る", branchTone: "ok" },
    ])

    expect(fresh).toContain('架空の二段目 <span class="flow-branch">違反あり → 差し戻し')
    expect(fresh).toContain('三段目 <span class="flow-branch">通る')
    expect(fresh).toContain("src/a.ts")
  })

  it("cards は項目ごとの札に、太字の名前と inline code を code の要素で描いた説明を置く", () => {
    const { container } = renderDirectLeaf(
      pair("cards", [
        { label: "架空の甲", text: "甲の説明 `c.ts`" },
        { label: "架空の乙", text: "乙の説明" },
      ]).part,
    )
    const cards = [...container.querySelectorAll(".report-card")]

    expect(cards.map((card) => card.querySelector("strong")?.textContent)).toEqual([
      "架空の甲",
      "架空の乙",
    ])
    expect(cards[0]?.querySelector("code")?.textContent).toBe("c.ts")
    expect(cards[1]?.textContent).toContain("乙の説明")
  })

  it("fold つきは畳み（Collapsible）で包む", () => {
    const fresh = leafHtml("bullet", [{ text: "架空の項目" }], "架空の根拠")

    expect(fresh).toMatch(/<div class="report-details"[^>]*><div class="astryx-collapsible/)
  })

  it.each(["bullet", "ordered"] as const)("%s は 10 件ちょうどなら畳まない", (style) => {
    const fresh = leafHtml(style, MANY.slice(0, 10))

    expect(fresh).not.toContain("ほか")
  })

  it.each(["bullet", "ordered"] as const)(
    "%s は 11 件以上で 10 件に畳み、押すと全部出る",
    (style) => {
      const { part } = pair(style, MANY)

      const { container } = renderDirectLeaf(part)
      expect(container.querySelectorAll("li")).toHaveLength(11)
      fireEvent.click(screen.getByRole("button", { name: "ほか 2 件" }))

      expect(container.querySelectorAll("li")).toHaveLength(12)
    },
  )

  it("「ほか n 件」を押すと、開いた最初の項目へフォーカスを移す", () => {
    const { container } = renderDirectLeaf(pair("bullet", MANY).part)

    fireEvent.click(screen.getByRole("button", { name: "ほか 2 件" }))

    expect(document.activeElement).toBe(container.querySelectorAll("li")[10])
  })

  it("check と flow と cards は 11 件以上でも畳まない", () => {
    const check = leafHtml("check", MANY)
    const flow = leafHtml("flow", MANY)
    const cards = leafHtml(
      "cards",
      MANY.map((item) => ({ label: "名", text: item.text })),
    )

    expect(check).not.toContain("ほか")
    expect(flow).not.toContain("ほか")
    expect(cards).not.toContain("ほか")
  })
})
