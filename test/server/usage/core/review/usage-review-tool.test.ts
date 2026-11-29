import { describe, expect, it } from "vitest"

import { createUsageReviewIntake } from "../../../../../src/server/usage/core/review/usage-review-tool.ts"
import type { SessionEvent } from "../../../../../src/shared/session/session-event.ts"
import { usageProposalKey } from "../../../../../src/shared/usage/usage-proposal.ts"
import {
  EMPTY_FINDINGS_EXTRAS,
  FICTIONAL_PROPOSAL_DETAIL,
} from "../../../../fixture/usage-proposal.ts"

const DISMISSED_PROPOSAL = {
  ...FICTIONAL_PROPOSAL_DETAIL,
  kind: "session-length",
  target: "",
  impact: "medium",
  title: "見送られる架空の提案",
  basis: "架空の根拠",
  action: "架空のやること",
  followUp: "delegate",
} as const

const KEPT_PROPOSAL = {
  ...DISMISSED_PROPOSAL,
  kind: "model-choice",
  target: "sonnet",
  title: "残る架空の提案",
} as const

const TASK_PROPOSAL = {
  ...KEPT_PROPOSAL,
  target: "haiku",
  title: "あとでやる架空の提案",
  followUp: "task",
} as const

const withTaskOperation = async (): Promise<boolean> => true
const withoutTaskOperation = async (): Promise<boolean> => false

describe("見送った提案の一覧（usage_review_stage の戻り値）", () => {
  it("見送った提案の識別子が、usage_review_stage の戻り値に載る", async () => {
    const intake = createUsageReviewIntake(
      () => [usageProposalKey(DISMISSED_PROPOSAL)],
      withTaskOperation,
      () => {},
    )

    const reply = await intake.enterStage("model", 7)

    expect(reply).toBe(
      [
        "ok",
        "利用者が見送った提案（種類:対象）。usage_review_result に入れない:",
        `- ${usageProposalKey(DISMISSED_PROPOSAL)}`,
      ].join("\n"),
    )
  })

  it('一度も見送っていないときは usage_review_stage の戻り値が "ok" だけ', async () => {
    const intake = createUsageReviewIntake(
      () => [],
      withTaskOperation,
      () => {},
    )

    expect(await intake.enterStage("model", 7)).toBe("ok")
  })
})

describe("Claude Code の診断（usage_review_stage の戻り値）", () => {
  const READY_DIAGNOSIS = {
    kind: "ready",
    diagnosis: {
      window: "week",
      requestCount: 120,
      sessionCount: 7,
      factors: [{ key: "always_on_context", pct: 34, count: 80 }],
      recommendations: [],
      attributions: [],
    },
  } as const

  const intakeFor = (dismissed: readonly string[] = [], taskOperation = withTaskOperation) =>
    createUsageReviewIntake(
      () => dismissed,
      taskOperation,
      () => {},
    )

  it("proposal の段でだけ、見送り・タスク運用なしの行のあとに診断の行が付く", async () => {
    const reader = async (): Promise<typeof READY_DIAGNOSIS> => READY_DIAGNOSIS
    const reply = await intakeFor(
      [usageProposalKey(DISMISSED_PROPOSAL)],
      withoutTaskOperation,
    ).enterStage("proposal", 7, reader)

    const lines = reply.split("\n")
    expect(lines[0]).toBe("ok")
    expect(lines.findIndex((line) => line.startsWith("利用者が見送った"))).toBe(1)
    expect(lines.findIndex((line) => line.startsWith("タスク運用なし"))).toBe(3)
    expect(lines[4]).toMatch(/^Claude Code の診断/)
    expect(lines.at(-1)).toBe("- 要因 always_on_context: 34%（80 件）")
  })

  it("取れないときは何も足さず、戻り値は ok のまま", async () => {
    const reply = await intakeFor().enterStage("proposal", 7, async () => ({
      kind: "unavailable",
    }))

    expect(reply).toBe("ok")
  })

  it("proposal 以外の段では口を呼ばない", async () => {
    let called = 0
    const reader = async (): Promise<typeof READY_DIAGNOSIS> => {
      called += 1
      return READY_DIAGNOSIS
    }

    expect(await intakeFor().enterStage("model", 7, reader)).toBe("ok")
    expect(called).toBe(0)
  })

  it("口には見直しの期間の日数を渡す", async () => {
    let received = 0
    await intakeFor().enterStage("proposal", 3, async (days) => {
      received = days
      return { kind: "unavailable" }
    })

    expect(received).toBe(3)
  })
})

describe("タスク運用が無いプロジェクトでの見直し", () => {
  it("usage_review_stage の戻り値で、followUp に task を使わないよう伝える", async () => {
    const intake = createUsageReviewIntake(
      () => [],
      withoutTaskOperation,
      () => {},
    )

    expect(await intake.enterStage("model", 7)).toBe(
      [
        "ok",
        "タスク運用なし（起動先の .beads が読めない）。提案の followUp は delegate だけにする",
      ].join("\n"),
    )
  })

  it("followUp が task の提案を含む結果は差し戻され、状態も変わらない", async () => {
    const events: SessionEvent[] = []
    const intake = createUsageReviewIntake(
      () => [],
      withoutTaskOperation,
      (event) => events.push(event),
    )

    const verdict = await intake.submit({
      days: 7,
      headline: "架空の冒頭の一言。",
      proposals: [KEPT_PROPOSAL, TASK_PROPOSAL],
      ...EMPTY_FINDINGS_EXTRAS,
    })

    expect(verdict).toEqual({
      kind: "rejected",
      text: [
        "見直しの結果を受け付けられない。直して `usage_review_result` を呼び直すこと:",
        "- タスク運用が無いのに `followUp` が `task` の提案が1件ある。`delegate` にする",
      ].join("\n"),
    })
    expect(events).toEqual([])
  })

  it("followUp が self（自分でやった）の提案はタスク運用が無くても受け付ける", async () => {
    const events: SessionEvent[] = []
    const intake = createUsageReviewIntake(
      () => [],
      withoutTaskOperation,
      (event) => events.push(event),
    )

    const verdict = await intake.submit({
      days: 7,
      headline: "架空の冒頭の一言。",
      proposals: [HABIT_PROPOSAL],
      ...EMPTY_FINDINGS_EXTRAS,
    })

    expect(verdict).toEqual({ kind: "accepted" })
    expect(events).toHaveLength(1)
  })
})

const HABIT_PROPOSAL = {
  ...KEPT_PROPOSAL,
  kind: "speak-only-step",
  target: "",
  category: "habit",
  change: "",
  followUp: "self",
} as const

describe("提案の欄の条（usage_review_result の差し戻し）", () => {
  /** 既定の結果の欄を submission で上書きして渡し、差し戻しの直し方の行（先頭の1行を除く）を返す。受け付けたら空の並び。 */
  async function rejectionLines(
    submission: Partial<Parameters<ReturnType<typeof createUsageReviewIntake>["submit"]>[0]>,
  ): Promise<readonly string[]> {
    const events: SessionEvent[] = []
    const intake = createUsageReviewIntake(
      () => [],
      withTaskOperation,
      (event) => events.push(event),
    )
    const verdict = await intake.submit({
      days: 7,
      headline: "架空の冒頭の一言。",
      proposals: [KEPT_PROPOSAL],
      ...EMPTY_FINDINGS_EXTRAS,
      ...submission,
    })
    if (verdict.kind === "accepted") {
      return []
    }
    expect(events).toEqual([])
    return verdict.text.split("\n").slice(1)
  }

  it("分類とボタンが食い違う提案は、組の直し方を言って差し戻す", async () => {
    const lines = await rejectionLines({
      proposals: [
        { ...HABIT_PROPOSAL, followUp: "delegate" },
        { ...KEPT_PROPOSAL, followUp: "self" },
      ],
    })

    expect(lines).toEqual([
      "- `category` と `followUp` の組が合わない提案が2件ある。`habit` は `self`、`setting`・`design` は `delegate` か `task` にする",
    ])
  })

  it("使い方（habit）の提案に検証指標の今の値が無ければ差し戻す", async () => {
    const { metricValue: _omitted, ...withoutMetric } = HABIT_PROPOSAL

    expect(await rejectionLines({ proposals: [withoutMetric] })).toEqual([
      "- `category` が `habit` なのに `metricValue` が無い提案が1件ある。検証指標の今の値を書く（測れないなら提案に入れない）",
    ])
  })

  it("分類と変えるもの（change）が食い違う提案は差し戻す", async () => {
    const lines = await rejectionLines({
      proposals: [
        { ...HABIT_PROPOSAL, change: "exampleSetting" },
        { ...KEPT_PROPOSAL, change: " " },
      ],
    })

    expect(lines).toEqual([
      "- `category` と `change` が合わない提案が2件ある。`habit` は `change` を空に、`setting`・`design` は変える設定の鍵かファイル・定義の名前を書く",
    ])
  })

  it("割合が 0〜100 の外にある見積もりと単発の大口は差し戻す", async () => {
    const lines = await rejectionLines({
      proposals: [
        {
          ...KEPT_PROPOSAL,
          estimate: { ...FICTIONAL_PROPOSAL_DETAIL.estimate, sharePctByPrice: 120 },
        },
        {
          ...TASK_PROPOSAL,
          estimate: { ...FICTIONAL_PROPOSAL_DETAIL.estimate, sharePct: -1 },
        },
      ],
      bursts: [{ name: "example-plugin", runs: 1, tokens: 10, sharePctByPrice: 101 }],
    })

    expect(lines).toEqual([
      "- 割合（`estimate.sharePct`・`estimate.sharePctByPrice`・`bursts` の `sharePctByPrice`）が 0〜100 の外にあるものが3件ある。集計の見積もりの節の値をそのまま写す",
    ])
  })

  it("失うもの・出典の値・見積もれない理由が空の提案は、空の欄として差し戻す", async () => {
    const lines = await rejectionLines({
      proposals: [
        { ...KEPT_PROPOSAL, loss: "" },
        { ...TASK_PROPOSAL, source: { kind: "official", value: " " } },
        {
          ...KEPT_PROPOSAL,
          target: "opus",
          estimate: { kind: "not-estimated", reason: "" },
        },
      ],
    })

    expect(lines).toEqual([
      "- `title` / `basis` / `action` / `loss` / `source.value` / `estimate.reason` のどれかが空の提案が3件ある。空の欄に中身を書く（失うものが無ければ `loss` は「なし」）",
    ])
  })

  it("効果（effects）が空でない結果は、空の並びにするよう差し戻す", async () => {
    const lines = await rejectionLines({
      effects: [{ kind: "memory-file", target: "", days: 7, currentValue: 1 }],
    })

    expect(lines).toEqual([
      "- `effects` に1件入っている。採用の控えがまだ渡っていないので空の並びにする",
    ])
  })

  it("欄がすべて揃った提案と単発の大口は受け付け、結果の効果は空の並びで流れる", async () => {
    const events: SessionEvent[] = []
    const intake = createUsageReviewIntake(
      () => [],
      withTaskOperation,
      (event) => events.push(event),
    )
    const bursts = [{ name: "example-plugin", runs: 2, tokens: 10, sharePctByPrice: 40 }]

    const verdict = await intake.submit({
      days: 7,
      headline: "架空の冒頭の一言。",
      proposals: [KEPT_PROPOSAL, HABIT_PROPOSAL],
      bursts,
      effects: [],
    })

    expect(verdict).toEqual({ kind: "accepted" })
    expect(events).toEqual([
      {
        kind: "usage-review-result",
        findings: {
          days: 7,
          headline: "架空の冒頭の一言。",
          proposals: [KEPT_PROPOSAL, HABIT_PROPOSAL],
          bursts,
          effects: [],
        },
      },
    ])
  })
})
