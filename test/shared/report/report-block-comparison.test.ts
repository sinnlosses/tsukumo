import { omit } from "remeda"
import { describe, expect, it } from "vitest"

import { REPORT_COMPONENT_SCHEMAS } from "../../../src/shared/report/a2ui-report-catalog.ts"

type Verdict = "recommend" | "adopt" | "reject"

const option = (name: string, verdict?: Verdict) => ({
  name,
  summary: `架空の${name}の要旨`,
  ...(verdict === undefined ? {} : { verdict }),
})

const valuesFor = (options: readonly object[]) => options.map(() => "架空の値")

const optionCompare = (
  options: readonly object[],
  criteria: readonly object[] = [{ name: "架空の観点", values: valuesFor(options) }],
) => ({ id: "oc", component: "OptionCompare", title: "架空の案の比較", options, criteria })

const parsed = (value: unknown) => REPORT_COMPONENT_SCHEMAS.OptionCompare.safeParse(value)

const issuePaths = (value: unknown) => parsed(value).error?.issues.map((issue) => issue.path)

describe("OptionCompare の入力の検査", () => {
  it("印なし・推奨 1 件・全部の案に採否・状態つきの値・画像つきの案は通る", () => {
    const decided = [option("案A", "adopt"), option("案B", "reject"), option("案C", "reject")]
    const accepted = [
      optionCompare([option("案A"), option("案B")]),
      optionCompare([option("案A", "recommend"), option("案B"), option("案C")]),
      optionCompare(decided),
      optionCompare(
        [option("案A"), option("案B")],
        [{ name: "架空の観点", values: [{ status: "ok", text: "架空の可" }, "架空の値"] }],
      ),
      optionCompare([{ ...option("案A"), picture: "shots/架空.png" }, option("案B")]),
    ]

    expect(accepted.map((value) => parsed(value).success)).toEqual(accepted.map(() => true))
  })

  it.each(["", "   "])("観点の値が「%s」の行は通り、空の文字列として読む", (value) => {
    const result = parsed(
      optionCompare(
        [option("案A"), option("案B")],
        [{ name: "架空の観点", values: [value, { status: "ok", text: "架空の可" }] }],
      ),
    )

    expect(result.data?.criteria.map((criterion) => criterion.values[0])).toEqual([""])
  })

  it("観点の値の数が案の数と違えば、その観点の values を指して落ちる", () => {
    const options = [option("案A"), option("案B"), option("案C")]

    expect(
      issuePaths(
        optionCompare(options, [
          { name: "架空の観点1", values: valuesFor(options) },
          { name: "架空の観点2", values: ["架空の値", "架空の値"] },
        ]),
      ),
    ).toEqual([["criteria", 1, "values"]])
  })

  it("推奨が 2 件以上なら options を指して落ちる", () => {
    expect(
      issuePaths(optionCompare([option("案A", "recommend"), option("案B", "recommend")])),
    ).toEqual([["options"]])
  })

  it.each([
    ["印の無い案が残る", [option("案A", "adopt"), option("案B")]],
    ["推奨と混ざる", [option("案A", "adopt"), option("案B", "recommend")]],
  ] as const)("採否の印が%s形は options を指して落ちる", (_, options) => {
    expect(issuePaths(optionCompare(options))).toEqual([["options"]])
  })

  it("案が 1 件か 5 件、観点が空なら落ちる", () => {
    const five = ["案A", "案B", "案C", "案D", "案E"].map((name) => option(name))

    expect(parsed(optionCompare([option("案A")])).success).toBe(false)
    expect(parsed(optionCompare(five)).success).toBe(false)
    expect(parsed(optionCompare([option("案A"), option("案B")], [])).success).toBe(false)
  })
})

const graphSide = (source: string) => ({
  kind: "graph",
  heading: "",
  direction: "TD",
  source,
  legend: [{ tone: "a", label: "架空の循環" }],
})

const compare = (sides: readonly object[]) => ({
  id: "cp",
  component: "Compare",
  title: "架空の依存の前後",
  relation: "before-after",
  sides,
})

const parsedCompare = (value: unknown) => REPORT_COMPONENT_SCHEMAS.Compare.safeParse(value)

describe("Compare の入力の検査", () => {
  it("graph の側は Graph と同じ向き・source・凡例のまま読む", () => {
    const before = graphSide("架空A -> 架空B: 送る\n架空B -.> 架空A: 戻す @a")

    expect(parsedCompare(compare([before, graphSide("架空A -> 架空C")])).data?.sides[0]).toEqual(
      before,
    )
  })

  it("左右で側の種類が違っても受ける", () => {
    const points = { kind: "points", heading: "", points: ["架空の点"] }

    expect(parsedCompare(compare([points, graphSide("架空A -> 架空B")])).success).toBe(true)
  })

  it("graph の側の source に箱が1つも無ければ、その側の source を指して落ちる", () => {
    expect(
      parsedCompare(compare([graphSide("架空A -> 架空B"), graphSide("")])).error?.issues.map(
        (issue) => issue.path,
      ),
    ).toEqual([["sides", 1, "source"]])
  })
})

const decisionItem = {
  topic: "架空の論点",
  adopted: { name: "架空の決定" },
  reason: "架空の理由",
  by: "user",
}

const decisions = (items: readonly object[]) => ({
  id: "dc",
  component: "Decisions",
  title: "架空の決定の一覧",
  items,
})

const parsedDecisions = (value: unknown) => REPORT_COMPONENT_SCHEMAS.Decisions.safeParse(value)

describe("Decisions の入力の検査", () => {
  it("不採用の案つきの件は通り、不採用の案を省いた件は空の並びとして読む", () => {
    const result = parsedDecisions(
      decisions([
        { ...decisionItem, rejected: [{ name: "架空の案", reason: "架空の退けた理由" }] },
        { ...decisionItem, by: "writer" },
      ]),
    )

    expect(result.data?.items.map((item) => item.rejected)).toEqual([
      [{ mark: "", name: "架空の案", reason: "架空の退けた理由" }],
      [],
    ])
  })

  it("案の記号は採った案と退けた案で読め、省いた記号と空白だけの記号は空の文字列として読む", () => {
    const result = parsedDecisions(
      decisions([
        {
          ...decisionItem,
          adopted: { mark: " 1b ", name: "架空の案B" },
          rejected: [
            { mark: "1a", name: "架空の案A", reason: "架空の退けた理由" },
            { mark: "  ", name: "架空の案C", reason: "架空の退けた理由" },
          ],
        },
        decisionItem,
      ]),
    )

    expect(
      result.data?.items.map((item) => [
        item.adopted,
        item.rejected.map((rejected) => rejected.mark),
      ]),
    ).toEqual([
      [{ mark: "1b", name: "架空の案B" }, ["1a", ""]],
      [{ mark: "", name: "架空の決定" }, []],
    ])
  })

  it.each(["topic", "adopted", "by"] as const)("%s が欠けた件は落ちる", (field) => {
    expect(parsedDecisions(decisions([omit(decisionItem, [field])])).success).toBe(false)
  })

  it.each(["user", "delegated", "writer"] as const)(
    "決定者が %s でも理由を省いた件は通り、理由を空の文字列として読む",
    (by) => {
      const result = parsedDecisions(decisions([{ ...omit(decisionItem, ["reason"]), by }]))

      expect(result.data?.items.map((item) => item.reason)).toEqual([""])
    },
  )

  it.each(["", "   "])("理由が「%s」の件は通り、省いた件と同じ空の文字列として読む", (reason) => {
    const result = parsedDecisions(decisions([{ ...decisionItem, reason }]))

    expect(result.data?.items.map((item) => item.reason)).toEqual([""])
  })

  it("不採用の案の理由が欠けた件は、その欄を指して落ちる", () => {
    const result = parsedDecisions(
      decisions([{ ...decisionItem, rejected: [{ name: "架空の案" }] }]),
    )

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([
      ["items", 0, "rejected", 0, "reason"],
    ])
  })

  it.each([
    ["論点が空白だけ", { ...decisionItem, topic: "  " }],
    ["採った案の名前が空白だけ", { ...decisionItem, adopted: { mark: "1a", name: "  " } }],
    ["不採用の案の理由が空", { ...decisionItem, rejected: [{ name: "架空の案", reason: "" }] }],
    ["決定者が 3 値の外", { ...decisionItem, by: "team" }],
  ] as const)("%sの件は落ちる", (_, item) => {
    expect(parsedDecisions(decisions([item])).success).toBe(false)
  })

  it("論点が 1 件も無ければ落ちる", () => {
    expect(parsedDecisions(decisions([])).success).toBe(false)
  })
})
