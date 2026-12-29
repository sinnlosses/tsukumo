import { cleanup, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import type { ReportImageSource } from "../../../../../src/browser/domain/report/report-image-source.ts"
import type { LeafValue } from "../../../../../src/browser/domain/report/report-leaf-value.ts"
import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { PLAIN_LEAF_VALUE, renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

type OptionComparePart = Extract<A2uiReportComponent, { readonly component: "OptionCompare" }>
type CompareOption = OptionComparePart["options"][number]

const CRITERIA = [
  { name: "架空の速さ", values: ["架空の値A1", "架空の値B1", "架空の値C1"] },
  {
    name: "架空の手間",
    values: [
      { status: "ok", text: "架空の値A2" },
      { status: "warn", text: "架空の値B2" },
      { status: "ng", text: "架空の値C2" },
    ],
  },
] as const satisfies OptionComparePart["criteria"]

const SHELVED: ReportImageSource = {
  kind: "shelved",
  toolUseId: "toolu_1",
  sizes: [
    { path: "/tmp/架空の案A.png", width: 640, height: 400 },
    { path: "/tmp/架空の案C.png", width: 640, height: 400 },
  ],
  unshelved: [],
}

function option(name: string, fields: Partial<CompareOption> = {}): CompareOption {
  return { name, summary: `${name}の要旨`, picture: "", ...fields }
}

const THREE_OPTIONS = [option("架空の案A"), option("架空の案B"), option("架空の案C")] as const

function drawn(
  options: readonly CompareOption[],
  extra: {
    readonly imageSource?: ReportImageSource
    readonly value?: LeafValue
    readonly criteria?: OptionComparePart["criteria"]
  } = {},
) {
  const part: OptionComparePart = {
    id: "oc",
    component: "OptionCompare",
    title: "架空の配置先の3案",
    options: [...options],
    criteria:
      extra.criteria ??
      CRITERIA.map((criterion) => ({
        name: criterion.name,
        values: criterion.values.slice(0, options.length),
      })),
    fold: "",
    aside: "",
  }
  const { container } = renderDirectLeaf(part, extra.imageSource, extra.value)
  const root = container.querySelector<HTMLElement>("[data-option-compare]")
  if (root === null) {
    throw new Error("選択肢の比較が描かれていない")
  }
  const groups = [...root.querySelectorAll<HTMLElement>("[role='group']")]
  const heads = root.querySelector<HTMLElement>("[aria-hidden='true']")
  return { container, root, groups, heads: [...(heads?.children ?? [])] }
}

describe("OptionCompare の部品", () => {
  it("案のまとまりが options の順に並び、値は観点の名前つきで criteria の順に並ぶ", () => {
    const { root, groups, heads } = drawn(THREE_OPTIONS)

    expect(root.dataset["optionCompare"]).toBe("3")
    expect(groups.map((group) => group.getAttribute("aria-label"))).toEqual([
      "架空の案A",
      "架空の案B",
      "架空の案C",
    ])
    expect(
      groups.map((group) =>
        [...group.querySelectorAll<HTMLElement>("[data-option-row]")].map((cell) => [
          cell.dataset["optionRow"],
          cell.textContent,
        ]),
      ),
    ).toEqual([
      [
        ["0", "架空の速さ架空の値A1"],
        ["1", "架空の手間架空の値A2"],
      ],
      [
        ["0", "架空の速さ架空の値B1"],
        ["1", "架空の手間架空の値B2"],
      ],
      [
        ["0", "架空の速さ架空の値C1"],
        ["1", "架空の手間架空の値C2"],
      ],
    ])
    expect(heads.map((head) => head.textContent)).toEqual(["案", "架空の速さ", "架空の手間"])
  })

  it("おすすめ・採用・不採用の印を出し、印の無い案には出さない", () => {
    const recommended = drawn([option("架空の案A", { verdict: "recommend" }), option("架空の案B")])
    expect(recommended.groups.map((group) => verdictLabelsOf(group))).toEqual([["おすすめ"], []])
    cleanup()

    const decided = drawn([
      option("架空の案A", { verdict: "adopt" }),
      option("架空の案B", { verdict: "reject" }),
    ])
    expect(decided.groups.map((group) => verdictLabelsOf(group))).toEqual([["採用"], ["不採用"]])
    expect(decided.groups.map((group) => toneOf(group))).toEqual(["emphasis", "neutral"])
  })

  it("印は案の名前と要旨より前に置き、印の無い案は名前から始まる", () => {
    const { groups } = drawn([
      option("架空の案A", { verdict: "recommend" }),
      option("架空の案B"),
      option("架空の案C", { summary: "" }),
    ])

    expect(
      groups.map((group) =>
        [...(group.firstElementChild?.firstElementChild?.children ?? [])].map(
          (line) => line.textContent,
        ),
      ),
    ).toEqual([
      ["おすすめ", "架空の案A", "架空の案Aの要旨"],
      ["架空の案B", "架空の案Bの要旨"],
      ["架空の案C"],
    ])
  })

  it("状態つきの値は図柄が状態の語を名前に持ち、文だけの値には図柄が無い", () => {
    const { groups } = drawn(THREE_OPTIONS)

    expect(
      groups.map((group) =>
        [...group.querySelectorAll<HTMLElement>("[data-option-row]")].map((cell) =>
          within(cell)
            .queryAllByRole("img")
            .map((mark) => mark.getAttribute("aria-label")),
        ),
      ),
    ).toEqual([
      [[], ["正常"]],
      [[], ["注意"]],
      [[], ["異常"]],
    ])
  })

  it.each([
    ["印の無い案", [option("架空の案A"), option("架空の案B")]],
    [
      "不採用の案",
      [option("架空の案A", { verdict: "reject" }), option("架空の案B", { verdict: "adopt" })],
    ],
  ] as const)("%sの値が空の文字列なら、記号を持たず「評価の記録なし」と描く", (_, options) => {
    const { groups } = drawn(options, {
      criteria: [{ name: "架空の速さ", values: ["", { status: "ok", text: "架空の可" }] }],
    })

    expect(
      groups.map((group) =>
        [...group.querySelectorAll<HTMLElement>("[data-option-row]")].map((cell) => [
          cell.textContent,
          within(cell).queryAllByRole("img").length,
        ]),
      ),
    ).toEqual([[["架空の速さ評価の記録なし", 0]], [["架空の速さ架空の可", 1]]])
  })

  it("画像を持つ案が1つでもあれば全部の案に画像の行を取り、見出しの列の頭は空ける", () => {
    const { groups, heads } = drawn(
      [
        option("架空の案A", { picture: "/tmp/架空の案A.png" }),
        option("架空の案B"),
        option("架空の案C", { picture: "/tmp/架空の案C.png" }),
      ],
      { imageSource: SHELVED },
    )

    expect(groups.map((group) => group.firstElementChild?.children.length)).toEqual([4, 4, 4])
    expect(
      groups.map((group) =>
        [...(group.firstElementChild?.firstElementChild?.querySelectorAll("img") ?? [])].map(
          (image) => image.alt,
        ),
      ),
    ).toEqual([["架空の案A"], [], ["架空の案C"]])
    expect(heads.map((head) => head.textContent)).toEqual(["", "", "架空の速さ", "架空の手間"])
  })

  it("どの案にも画像が無ければ画像の行を取らない", () => {
    const { groups } = drawn(THREE_OPTIONS)

    expect(groups.map((group) => group.firstElementChild?.children.length)).toEqual([3, 3, 3])
    expect(groups.flatMap((group) => [...group.querySelectorAll("img")])).toEqual([])
  })

  it("題と表の番号が本体の上に付く", () => {
    const { container, root } = drawn(THREE_OPTIONS, {
      value: { ...PLAIN_LEAF_VALUE, captionNumber: { kind: "table", ordinal: 2 } },
    })

    const number = within(container).getByText("表2")
    const caption = number.parentElement ?? number
    expect(caption.textContent).toBe("表2 架空の配置先の3案")
    expect(root.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_PRECEDING).toBe(
      Node.DOCUMENT_POSITION_PRECEDING,
    )
  })
})

const VERDICT_LABELS = ["おすすめ", "採用", "不採用"] as const

function toneOf(group: HTMLElement): string | undefined {
  return group.querySelector<HTMLElement>("[data-tone]")?.dataset["tone"]
}

function verdictLabelsOf(group: HTMLElement): readonly string[] {
  return VERDICT_LABELS.filter((label) => within(group).queryByText(label) !== null)
}
