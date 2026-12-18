// `report` の a2ui 版で、主役の欄（`figure`）に置く部品ごとの受理と差し戻しを、モデルが見るのと同じ `tools/call` で確かめる。

import { omit } from "remeda"
import { describe, expect, it } from "vitest"

import { reportOutline } from "../../../../../src/shared/report/report-outline.ts"
import { staticOf } from "../../../../fixture/static-component-list.ts"
import { optionCompare, ROOT, session, VALID } from "./sdk-report-tool-a2ui-harness.ts"

describe("a2ui の report の受理と差し戻し", () => {
  it("図派の既定で、主役の欄に選択肢の比較を置いた一覧は通る", async () => {
    const { reply, drawn } = await session().call([
      { ...omit(ROOT, ["figureNone"]), figure: "oc" },
      ...VALID.slice(1),
      optionCompare("oc", ["架空の値", "架空の値"]),
    ])

    expect(reply.isError).toBe(false)
    expect(reportOutline(staticOf(drawn?.components ?? [])).figure).toMatchObject([
      { component: "OptionCompare", title: "架空の保存先の2案" },
    ])
  })

  it("主役の欄に決定の一覧を置いた一覧は通り、決定者が 3 値の外なら入力の検査で差し戻す", async () => {
    const withDecisions = (by: string) => [
      { ...omit(ROOT, ["figureNone"]), figure: "dc" },
      ...VALID.slice(1),
      {
        id: "dc",
        component: "Decisions",
        title: "架空の2つの論点",
        items: [
          {
            topic: "架空の論点1",
            adopted: { mark: "1a", name: "架空の決定1" },
            reason: "架空の理由1",
            by: "user",
          },
          { topic: "架空の論点2", adopted: { name: "架空の決定2" }, reason: "架空の理由2", by },
        ],
      },
    ]

    const accepted = await session().call(withDecisions("delegated"))
    const rejected = await session().call(withDecisions("team"))

    expect(accepted.reply.isError).toBe(false)
    expect(reportOutline(staticOf(accepted.drawn?.components ?? [])).figure).toMatchObject([
      { component: "Decisions", title: "架空の2つの論点" },
    ])
    expect(rejected.reply.isError).toBe(true)
    expect(rejected.reply.text).toContain("Input validation error")
    expect(rejected.drawn).toBeUndefined()
  })

  describe("主役の欄の確認済みの場面", () => {
    const scene = (label: string, width: number) => ({
      path: `shots/${label}.png`,
      label,
      width,
      status: "ok",
    })
    const withShots = (items: readonly unknown[]) => [
      { ...omit(ROOT, ["figureNone"]), figure: "sh" },
      ...VALID.slice(1),
      { id: "sh", component: "Shots", title: "架空の画面の 2 場面", items },
    ]

    it("2 場面の一覧は通り、主役の欄に描く", async () => {
      const { reply, drawn } = await session().call(
        withShots([scene("架空の広い幅", 1400), scene("架空の狭い幅", 390)]),
      )

      expect(reply.isError).toBe(false)
      expect(reportOutline(staticOf(drawn?.components ?? [])).figure).toMatchObject([
        { component: "Shots", title: "架空の画面の 2 場面" },
      ])
    })

    it.each([
      ["場面が 1 件", [scene("架空の広い幅", 1400)]],
      [
        "幅の欠けた場面",
        [scene("架空の広い幅", 1400), omit(scene("架空の狭い幅", 390), ["width"])],
      ],
      [
        "結果の欠けた場面",
        [scene("架空の広い幅", 1400), omit(scene("架空の狭い幅", 390), ["status"])],
      ],
    ])("%s は入力の検査で差し戻す", async (_, items) => {
      const { reply, drawn } = await session().call(withShots(items))

      expect(reply.isError).toBe(true)
      expect(reply.text).toContain("Input validation error")
      expect(drawn).toBeUndefined()
    })
  })

  describe("主役の欄の計測値の分布", () => {
    const withSamples = (values: readonly number[]) => [
      { ...omit(ROOT, ["figureNone"]), figure: "sa" },
      ...VALID.slice(1),
      {
        id: "sa",
        component: "Samples",
        title: "架空の計測",
        values,
        unit: "秒",
        label: "架空の待ち時間",
        target: { value: 1, label: "目標" },
      },
    ]

    it("3 件の値の一覧は通り、主役の欄に描く", async () => {
      const { reply, drawn } = await session().call(withSamples([1.2, 1.4, 1.3]))

      expect(reply.isError).toBe(false)
      expect(reportOutline(staticOf(drawn?.components ?? [])).figure).toMatchObject([
        { component: "Samples", title: "架空の計測" },
      ])
    })

    it("値が 2 件の一覧は入力の検査で差し戻す", async () => {
      const { reply, drawn } = await session().call(withSamples([1.2, 1.4]))

      expect(reply.isError).toBe(true)
      expect(reply.text).toContain("Input validation error")
      expect(drawn).toBeUndefined()
    })
  })

  describe("主役の欄の原因の連鎖", () => {
    const withCauseChain = (link: object) => [
      { ...omit(ROOT, ["figureNone"]), figure: "cc" },
      ...VALID.slice(1),
      {
        id: "cc",
        component: "CauseChain",
        title: "架空の一覧が空になる原因",
        symptom: { text: "架空の一覧が空になる", evidence: "架空の記録に 0 件" },
        links: [{ text: "架空の検査が全件を落とす", evidence: "架空.ts:12", ...link }],
        fix: { text: "架空の上限を直す", state: "proposed" },
      },
    ]

    it("確定の段の連鎖は通り、主役の欄に描く", async () => {
      const { reply, drawn } = await session().call(withCauseChain({ certainty: "confirmed" }))

      expect(reply.isError).toBe(false)
      expect(reportOutline(staticOf(drawn?.components ?? [])).figure).toMatchObject([
        { component: "CauseChain", title: "架空の一覧が空になる原因" },
      ])
    })

    it("確定でないのに確かめ方の無い段は入力の検査で差し戻す", async () => {
      const { reply, drawn } = await session().call(withCauseChain({ certainty: "inferred" }))

      expect(reply.isError).toBe(true)
      expect(reply.text).toContain("Input validation error")
      expect(drawn).toBeUndefined()
    })
  })

  describe("主役の欄の停止の状況", () => {
    const halt = {
      id: "hp",
      component: "HaltPoint",
      stoppedAt: "架空の移行の 3 番目のフェーズ",
      cause: "架空の重複したキー",
      evidence: "架空.log:12",
      kept: [],
      reverted: ["架空の移行済みの行"],
      needs: "架空の重複の扱いの決定",
    }
    const withHalt = (part: object) => [
      { ...omit(ROOT, ["figureNone"]), figure: "hp" },
      ...VALID.slice(1),
      part,
    ]

    it("残したものが空の並びの停止の状況は通り、主役の欄に描く", async () => {
      const { reply, drawn } = await session().call(withHalt(halt))

      expect(reply.isError).toBe(false)
      expect(reportOutline(staticOf(drawn?.components ?? [])).figure).toMatchObject([
        { component: "HaltPoint", kept: [], stoppedAt: "架空の移行の 3 番目のフェーズ" },
      ])
    })

    it("戻したものの欠けた停止の状況は入力の検査で差し戻す", async () => {
      const { reply, drawn } = await session().call(withHalt(omit(halt, ["reverted"])))

      expect(reply.isError).toBe(true)
      expect(reply.text).toContain("Input validation error")
      expect(drawn).toBeUndefined()
    })
  })

  describe("主役の欄の所見の一覧", () => {
    const finding = { question: "架空の問い?", claim: "架空の所見", certainty: "confirmed" }
    const withClaims = (items: readonly object[]) => [
      { ...omit(ROOT, ["figureNone"]), figure: "cl" },
      ...VALID.slice(1),
      { id: "cl", component: "Claims", items },
    ]

    it("全部の項目が問いを持つ一覧は通り、主役の欄に描く", async () => {
      const { reply, drawn } = await session().call(
        withClaims([{ ...finding, source: "`架空.ts:3`" }]),
      )

      expect(reply.isError).toBe(false)
      expect(reportOutline(staticOf(drawn?.components ?? [])).figure).toMatchObject([
        { component: "Claims", items: [{ question: "架空の問い?" }] },
      ])
    })

    it.each([
      ["出どころの無い問いつきの確定の項目は入力の検査", [finding], "Input validation error"],
      [
        "問いの無い項目が混ざると構造の検査",
        [
          { ...finding, source: "`架空.ts:3`" },
          { claim: "架空の主張", certainty: "confirmed" },
        ],
        "問いの無い主張はセクションに置く",
      ],
    ])("%sで差し戻す", async (_, items, text) => {
      const { reply, drawn } = await session().call(withClaims(items))

      expect(reply.isError).toBe(true)
      expect(reply.text).toContain(text)
      expect(drawn).toBeUndefined()
    })
  })

  it("主役の欄にレビューの指摘を置いた一覧は通り、重さが 2 値の外なら入力の検査で差し戻す", async () => {
    const withReview = (severity: string) => [
      { ...omit(ROOT, ["figureNone"]), figure: "rv" },
      ...VALID.slice(1),
      {
        id: "rv",
        component: "ReviewFindings",
        title: "架空のレビュー",
        items: [{ severity, title: "架空の指摘", location: "`架空.ts:1`", state: "open" }],
      },
    ]

    const accepted = await session().call(withReview("major"))
    const rejected = await session().call(withReview("critical"))

    expect(accepted.reply.isError).toBe(false)
    expect(reportOutline(staticOf(accepted.drawn?.components ?? [])).figure).toMatchObject([
      { component: "ReviewFindings", title: "架空のレビュー" },
    ])
    expect(rejected.reply.isError).toBe(true)
    expect(rejected.reply.text).toContain("Input validation error")
    expect(rejected.drawn).toBeUndefined()
  })
})
