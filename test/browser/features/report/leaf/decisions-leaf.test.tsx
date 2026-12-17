import { cleanup, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { PLAIN_LEAF_VALUE, renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

type DecisionsPart = Extract<A2uiReportComponent, { readonly component: "Decisions" }>
type DecisionItem = DecisionsPart["items"][number]

const ITEMS = [
  {
    topic: "架空の論点1",
    decision: "架空の決定1",
    reason: "架空の理由1",
    by: "user",
    rejected: [
      { name: "架空の案A", reason: "架空の退けた理由A" },
      { name: "架空の案B", reason: "架空の退けた理由B" },
    ],
  },
  {
    topic: "架空の論点2",
    decision: "架空の決定2",
    reason: "架空の理由2",
    by: "delegated",
    rejected: [],
  },
  {
    topic: "架空の論点3",
    decision: "架空の決定3",
    reason: "架空の理由3",
    by: "writer",
    rejected: [],
  },
] as const satisfies readonly DecisionItem[]

function drawn(captionOrdinal?: number, items: readonly DecisionItem[] = ITEMS) {
  const part: DecisionsPart = {
    id: "dc",
    component: "Decisions",
    title: "架空の3つの論点",
    items: items.map((item) => ({ ...item, rejected: [...item.rejected] })),
    fold: "",
    aside: "",
  }
  const { container } = renderDirectLeaf(
    part,
    undefined,
    captionOrdinal === undefined
      ? PLAIN_LEAF_VALUE
      : { ...PLAIN_LEAF_VALUE, captionNumber: { kind: "figure", ordinal: captionOrdinal } },
  )
  return { container, rows: within(container).getAllByRole("listitem") }
}

describe("Decisions の部品", () => {
  it("論点ごとの行が書いた順に並び、行に論点・決定・理由が出る", () => {
    const { rows } = drawn()

    expect(rows.map((row) => within(row).getByText(/^架空の論点/).textContent)).toEqual([
      "架空の論点1",
      "架空の論点2",
      "架空の論点3",
    ])
    expect(
      rows.map((row) => [
        within(row).queryByText(/^架空の決定/)?.textContent,
        within(row).queryByText(/^架空の理由/)?.textContent,
      ]),
    ).toEqual([
      ["架空の決定1", "架空の理由1"],
      ["架空の決定2", "架空の理由2"],
      ["架空の決定3", "架空の理由3"],
    ])
  })

  it("決定者の印は 3 値ごとの文言で出る", () => {
    const { rows } = drawn()

    expect(
      rows.map((row) => DECIDER_LABELS.filter((label) => within(row).queryByText(label) !== null)),
    ).toEqual([["利用者が決定"], ["委任を受けて書き手が選択"], ["書き手が選択・未確認"]])
  })

  it("不採用の案がある行だけに「不採用」と 名前（理由） が出る", () => {
    const { rows } = drawn()

    const rejectedLines = rows.map((row) => {
      const label = within(row).queryByText("不採用")
      return label?.parentElement?.textContent
    })
    expect(rejectedLines).toEqual([
      "不採用架空の案A（架空の退けた理由A）／架空の案B（架空の退けた理由B）",
      undefined,
      undefined,
    ])
  })

  it("書き手が選んだ行の印は灰で、書き手だけの一覧に注意の色の印が無い", () => {
    const { container, rows } = drawn(
      undefined,
      ITEMS.map((item) => ({ ...item, by: "writer" as const })),
    )

    expect(
      rows.map(
        (row) => within(row).getByText("書き手が選択・未確認").parentElement?.dataset["tone"],
      ),
    ).toEqual(["neutral", "neutral", "neutral"])
    expect(container.querySelectorAll("[data-tone='warn']")).toHaveLength(0)
  })

  it("理由を省いた行のうち、不採用の案がある行だけに決定の後ろへ「理由の記録なし」が出る", () => {
    const { rows } = drawn(undefined, [
      { ...ITEMS[0], reason: "" },
      { ...ITEMS[1], reason: "" },
      ITEMS[2],
    ])

    const unrecorded = rows.map((row) => within(row).queryByText("理由の記録なし"))
    expect(unrecorded.map((label) => label !== null)).toEqual([true, false, false])
    const decision = within(rows[0] ?? document.body).getByText("架空の決定1")
    expect(
      decision.compareDocumentPosition(unrecorded[0] ?? decision) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it("題と図の番号が一覧の下に付く", () => {
    const { container } = drawn(3)

    const number = within(container).getByText("図3")
    const caption = number.parentElement ?? number
    const list = within(container).getByRole("list")
    expect(caption.textContent).toBe("図3 架空の3つの論点")
    expect(list.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })
})

const DECIDER_LABELS = ["利用者が決定", "委任を受けて書き手が選択", "書き手が選択・未確認"] as const
