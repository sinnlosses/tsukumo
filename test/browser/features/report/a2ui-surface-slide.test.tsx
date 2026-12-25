import { render, screen } from "@testing-library/react"
import { beforeAll, describe, expect, it } from "vitest"

import { loadMarkdown } from "../../../../src/browser/features/report/markdown.tsx"
import { Report } from "../../../../src/browser/features/report/report.tsx"
import { a2uiParts } from "../../../fixture/a2ui-component.ts"
import { partsDraftOf, WRITING_DRAFT } from "../../../fixture/a2ui-draft.ts"
import { regionsOfParts } from "../../../fixture/report-region.ts"

beforeAll(async () => {
  await loadMarkdown()
})

const NO_CLASS_NAMES = { className: "", revealClassName: "", blockClassName: "" }

const CHECK = {
  status: "ng",
  label: "架空の検証",
  figure: "",
  command: "",
  detail: "",
  howToVerify: "",
}

const TABLE = {
  id: "t1",
  component: "Table",
  title: "架空の表",
  columns: ["項目", "数"],
  rows: [["架空の行", "1"]],
}

const DETAIL_TABLE = { ...TABLE, id: "t2", title: "架空の詳しい表" }

function renderParts(components: readonly unknown[]): HTMLElement {
  return render(
    <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={regionsOfParts(components)} />,
  ).container
}

const FIRST_SLIDE = {
  id: "sl1",
  component: "Slide",
  heading: "架空の1枚目の結論",
  visual: "t1",
  text: "p1",
  details: ["t2"],
}

const SECOND_SLIDE = { id: "sl2", component: "Slide", heading: "架空の図の無い1枚", text: "p2" }

/** 根・1枚目（visual・text・details）・2枚目（text だけ）の順の一覧。`slides` で2枚を差し替える。 */
function slideParts(
  root: Readonly<Record<string, unknown>> = {},
  slides: { readonly first?: object; readonly second?: object } = {},
): readonly unknown[] {
  return [
    {
      id: "root",
      component: "Report",
      conclusion: ["架空の結論。"],
      children: ["sl1", "sl2"],
      ...root,
    },
    { ...FIRST_SLIDE, ...slides.first },
    TABLE,
    { id: "p1", component: "Paragraph", text: "架空の1枚目の本文。" },
    DETAIL_TABLE,
    { ...SECOND_SLIDE, ...slides.second },
    { id: "p2", component: "Paragraph", text: "架空の2枚目の本文。" },
  ]
}

function sectionRegions(container: HTMLElement): readonly Element[] {
  return [...container.querySelectorAll("[data-report-section]")]
}

const PART_SKELETON = '[data-report-pending="part"]'

/** 部品の一覧を、書いている途中の草稿として骨組みつきで描く。 */
function renderDraft(components: readonly unknown[]): HTMLElement {
  const draft = partsDraftOf("toolu_drafted", a2uiParts(...components), WRITING_DRAFT)
  return render(
    <Report
      reveal={false}
      turnId={1}
      {...NO_CLASS_NAMES}
      body={draft.regions}
      pending={{ ...draft.pending, blink: false }}
    />,
  ).container
}

/** 欄の直の子の字の並び。骨組みは `skeleton` と書く。 */
function childTexts(region?: Element): readonly string[] {
  return [...(region?.children ?? [])].map((child) =>
    child.matches(PART_SKELETON) ? "skeleton" : (child.textContent ?? ""),
  )
}

describe("Slide のレポート", () => {
  it("スライド1枚は欄1つで、欄の直の子に 見出し → visual → text → 検証の帯 → 閉じた畳み の順に並ぶ", () => {
    const container = renderParts(slideParts({ checks: [{ ...CHECK, supports: ["sl1"] }] }))
    const [first] = sectionRegions(container)
    const children = [...(first?.children ?? [])]

    expect(sectionRegions(container)).toHaveLength(2)
    expect(children.map((child) => child.textContent)).toEqual([
      "架空の1枚目の結論",
      expect.stringContaining("架空の表"),
      "架空の1枚目の本文。",
      "✕ 落ちた架空の検証",
      expect.stringContaining("詳しく"),
    ])
    expect(children[0]?.tagName).toBe("H3")
    expect(screen.getByText("架空の詳しい表").closest("[hidden]")).not.toBeNull()
  })

  it("visual と details の無いスライドは、見出しと本文だけを描き、畳みを出さない", () => {
    const container = renderParts(slideParts())
    const second = sectionRegions(container)[1]

    expect([...(second?.children ?? [])].map((child) => child.textContent)).toEqual([
      "架空の図の無い1枚",
      "架空の2枚目の本文。",
    ])
  })

  it("Section の欄は今どおり、検証の帯を節の末尾に置く", () => {
    const container = renderParts([
      {
        id: "root",
        component: "Report",
        conclusion: ["架空の結論。"],
        children: ["s1"],
        checks: [{ ...CHECK, supports: ["s1"] }],
      },
      { id: "s1", component: "Section", heading: "架空の節", children: ["p1", "t1"] },
      { id: "p1", component: "Paragraph", text: "架空の節の本文。" },
      TABLE,
    ])
    const children = [...(sectionRegions(container)[0]?.children ?? [])]

    expect(children.map((child) => child.textContent)).toEqual([
      "架空の節",
      "架空の節の本文。",
      expect.stringContaining("架空の表"),
      "✕ 落ちた架空の検証",
    ])
  })

  it("表の番号は閉じた畳みの中も数え、次のスライドの表はその次の番号を持つ", () => {
    renderParts([
      ...slideParts({}, { second: { visual: "t3" } }),
      { ...TABLE, id: "t3", title: "架空の2枚目の表" },
    ])

    expect(screen.getByRole("figure", { name: /^表1\s*架空の表$/ })).toBeDefined()
    expect(
      screen.getByRole("figure", { name: /^表2\s*架空の詳しい表$/, hidden: true }),
    ).toBeDefined()
    expect(screen.getByRole("figure", { name: /^表3\s*架空の2枚目の表$/ })).toBeDefined()
  })
})

describe("Slide の草稿", () => {
  it("届いた Slide は、見出しの直後に visual の骨組みを置く", () => {
    const container = renderDraft(slideParts().slice(0, 2))
    const regions = [...container.querySelectorAll('[data-report-region="pending"]')]

    expect(regions).toHaveLength(1)
    expect(childTexts(regions[0])).toEqual(["架空の1枚目の結論", "skeleton"])
  })

  it("details を待つ Slide は、届いた部品が無ければ畳みを出さずに本文の直後へ骨組みを置く", () => {
    const container = renderDraft(slideParts().slice(0, 4))

    expect(childTexts(sectionRegions(container)[0])).toEqual([
      "架空の1枚目の結論",
      expect.stringContaining("架空の表"),
      "架空の1枚目の本文。",
      "skeleton",
    ])
  })

  it("details の2つ目を待つ Slide は、閉じた畳みの直後に骨組みを置く", () => {
    const container = renderDraft(
      slideParts({ children: ["sl1"] }, { first: { details: ["t2", "t3"] } }).slice(0, 5),
    )

    expect(childTexts(sectionRegions(container)[0])).toEqual([
      "架空の1枚目の結論",
      expect.stringContaining("架空の表"),
      "架空の1枚目の本文。",
      expect.stringContaining("詳しく"),
      "skeleton",
    ])
  })
})
