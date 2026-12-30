import { describe, expect, it } from "vitest"

import { buildNextSteps } from "../../../../../src/browser/features/report/domain/next-step-plan.ts"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"

const options: A2uiReportComponent = {
  id: "options-1",
  component: "Options",
  title: "架空の比べ",
  items: [
    { name: "架空の案A", verdict: "adopt", reason: "理由" },
    { name: "架空の案B", verdict: "consider", reason: "理由" },
    { name: "架空の案C", verdict: "reject", reason: "理由" },
  ],
  fold: "",
  aside: "",
}

const claim = (certainty: "confirmed" | "inferred" | "unverified", howToVerify: string) => ({
  claim: `架空の主張 ${certainty}`,
  certainty,
  basis: "",
  howToVerify,
  question: "",
  source: "",
})

const claims = (items: ReturnType<typeof claim>[]): A2uiReportComponent => ({
  id: "claims-1",
  component: "Claims",
  items,
  fold: "",
  aside: "",
})

const none = { kind: "none" } as const

describe("buildNextSteps", () => {
  it("続きの依頼の文（request）があれば「続ける」の下書きになり、無ければ「続きを進めて。」", () => {
    const draftOf = (request?: string) =>
      buildNextSteps({
        components: [],
        sessionRemaining: {
          kind: "remaining",
          text: "架空の残り",
          ...(request === undefined ? {} : { request }),
        },
        outcome: "finished",
      }).find((step) => step.kind === "continue")

    expect(draftOf("  架空の手順を書いて。 ")).toMatchObject({ draft: "架空の手順を書いて。" })
    expect(draftOf()).toMatchObject({ draft: "続きを進めて。" })
  })

  it("吹き出しが残りを声に出している間は、「続ける」の札を残して添え書きの残りだけを出さない", () => {
    const continueOf = (remainingVoiced?: boolean) =>
      buildNextSteps({
        components: [],
        sessionRemaining: { kind: "remaining", text: "架空の残り" },
        ...(remainingVoiced === undefined ? {} : { remainingVoiced }),
      }).find((step) => step.kind === "continue")

    expect(continueOf()).toMatchObject({ label: "続きを進めて。", note: "架空の残り" })
    expect(continueOf(false)).toMatchObject({ label: "続きを進めて。", note: "架空の残り" })
    expect(continueOf(true)).toMatchObject({ label: "続きを進めて。", note: "" })
  })

  it("種類は 再開する → 確かめる → 別の案で進める の順に出る", () => {
    const steps = buildNextSteps({
      components: [options, claims([claim("inferred", "架空の手順")])],
      sessionRemaining: { kind: "remaining", text: "架空の残り" },
      outcome: "stopped",
    })

    expect(steps.map((step) => step.kind)).toEqual(["resume", "verify", "alternative"])
    expect(steps[2]).toMatchObject({
      alternatives: [
        { name: "架空の案B", draft: "「架空の案B」で進めて。" },
        { name: "架空の案C", draft: "「架空の案C」で進めて。" },
      ],
    })
  })

  it("止めたレポートの残りの作業は「再開する」の1枚にまとめ、添え書きに残りを出す", () => {
    const stepsOf = (request?: string, remainingVoiced = false) =>
      buildNextSteps({
        components: [],
        sessionRemaining: {
          kind: "remaining",
          text: "架空の残り",
          ...(request === undefined ? {} : { request }),
        },
        remainingVoiced,
        outcome: "stopped",
      })

    expect(stepsOf()).toEqual([
      {
        kind: "resume",
        kindLabel: "再開する",
        label: "止めたところから再開して。",
        note: "架空の残り",
        draft: "止めたところから再開して。",
      },
    ])
    expect(stepsOf("架空の続きを進めて。")).toMatchObject([
      { kind: "resume", draft: "架空の続きを進めて。", note: "架空の残り" },
    ])
    expect(stepsOf(undefined, true)).toMatchObject([{ kind: "resume", note: "" }])
  })

  it("止めたレポートで書き手の勧めが「再開する」と同じ下書きなら、勧めの1枚にまとめる", () => {
    const steps = buildNextSteps({
      components: [
        {
          id: "root",
          component: "Report",
          children: [],
          nextSteps: [{ name: "架空の勧め", draft: "架空の続きを進めて。" }],
        },
      ],
      sessionRemaining: { kind: "remaining", text: "架空の残り", request: "架空の続きを進めて。" },
      outcome: "stopped",
    })

    expect(steps).toMatchObject([{ kind: "suggestion", note: "架空の残り" }])
    expect(steps).toHaveLength(1)
  })

  it("どの札も、主の字が押すと入る文の1行目と一致する", () => {
    const steps = buildNextSteps({
      components: [options, claims([claim("inferred", "架空の手順")])],
      sessionRemaining: { kind: "remaining", text: "架空の残り" },
      outcome: "stopped",
    })

    for (const step of steps) {
      if (step.kind !== "alternative") {
        expect(step.label).toBe(step.draft.split("\n")[0])
      }
    }
  })

  it("元の欄が無い種類は出さず、1つも無ければ空になる", () => {
    expect(
      buildNextSteps({
        components: [],
        sessionRemaining: none,
        outcome: "finished",
      }),
    ).toEqual([])
    expect(
      buildNextSteps({
        components: [claims([claim("confirmed", "")])],
        sessionRemaining: { kind: "unrecorded" },
      }),
    ).toEqual([])
  })

  it("sessionRemaining が無ければ Options の採った案の題で続ける", () => {
    const steps = buildNextSteps({ components: [options], sessionRemaining: none })

    expect(steps[0]).toMatchObject({
      kind: "continue",
      kindLabel: "続ける",
      label: "「架空の案A」で進めて。",
      draft: "「架空の案A」で進めて。",
    })
  })

  it("お願いの選択肢があるレポートは、止めたレポートでも次の一手を1つも作らない", () => {
    const root: A2uiReportComponent = {
      id: "root",
      component: "Report",
      children: ["options-1", "claims-1"],
      favor: "架空のお願い",
      favorOptions: [{ name: "架空の選択肢", draft: "架空の選択肢で進めて" }],
      nextSteps: [{ name: "架空の勧め", draft: "架空の隣も直して。" }],
    }
    const stepsOf = (outcome: "finished" | "stopped") =>
      buildNextSteps({
        components: [root, options, claims([claim("inferred", "架空の手順")])],
        sessionRemaining: { kind: "remaining", text: "架空の残り" },
        outcome,
        nextTasks: [{ id: "T-1", summary: "架空のタスク1", followUp: true }],
      })

    expect(stepsOf("finished")).toEqual([])
    expect(stepsOf("stopped")).toEqual([])
  })

  it("選択肢の無いお願いのレポートは、次の一手を今の並びで作る", () => {
    const root: A2uiReportComponent = {
      id: "root",
      component: "Report",
      children: ["options-1"],
      favor: "架空のお願い",
    }
    const steps = buildNextSteps({
      components: [root, options],
      sessionRemaining: { kind: "remaining", text: "架空の残り" },
    })

    expect(steps.map((step) => step.kind)).toEqual(["continue", "alternative"])
  })

  it("推測と未確認が混じれば件数だけ、レポートと同じく推測を先に並べ、howToVerify の無い主張は確かめ方の行を持たない", () => {
    const [step] = buildNextSteps({
      components: [claims([claim("unverified", ""), claim("inferred", "架空の手順")])],
      sessionRemaining: none,
    })

    expect(step).toEqual({
      kind: "verify",
      kindLabel: "確かめる: 2 件",
      label: "次の点を確かめて。",
      note: ["1. 架空の主張 inferred", "2. 架空の主張 unverified"].join("\n"),
      draft: [
        "次の点を確かめて。",
        "1. 架空の主張 inferred",
        "   確かめ方: 架空の手順",
        "2. 架空の主張 unverified",
      ].join("\n"),
    })
  })

  it("未確認だけなら未確認 n 件、推測だけなら推測 n 件", () => {
    const labelOf = (certainty: "inferred" | "unverified") =>
      buildNextSteps({
        components: [claims([claim(certainty, "手順")])],
        sessionRemaining: none,
      }).flatMap((step) => (step.kind === "verify" ? [step.kindLabel] : []))[0]

    expect(labelOf("unverified")).toBe("確かめる: 未確認 1 件")
    expect(labelOf("inferred")).toBe("確かめる: 推測 1 件")
  })
})

describe("buildNextSteps の次のタスク", () => {
  const candidates = [
    { id: "T-1", summary: "架空のタスク1", followUp: false },
    { id: "T-2", summary: "架空のタスク2", followUp: false },
    { id: "T-3", summary: "架空のタスク3", followUp: false },
  ]
  const followUps = [
    { id: "F-1", summary: "架空の後続1", followUp: true },
    { id: "F-2", summary: "架空の後続2", followUp: true },
    { id: "F-3", summary: "架空の後続3", followUp: true },
    { id: "F-4", summary: "架空の後続4", followUp: true },
  ]
  const taskIdsOf = (steps: ReturnType<typeof stepsOf>) =>
    steps.flatMap((step) => (step.kind === "next-task" ? [`${step.kindLabel}:${step.taskId}`] : []))
  const stepsOf = (outcome: "finished" | "stopped" | "no-task", nextTasks = candidates) =>
    buildNextSteps({
      components: [],
      sessionRemaining: none,
      ...(outcome === "no-task" ? {} : { outcome }),
      nextTasks,
    })

  it("タスクを終えたレポートは、候補の先頭2件を末尾に並べ、押すとその ID の依頼と題が入る", () => {
    expect(stepsOf("finished")).toEqual([
      {
        kind: "next-task",
        taskId: "T-1",
        kindLabel: "次のタスク",
        label: "タスク T-1 を進めて。",
        note: "架空のタスク1",
        draft: "タスク T-1 を進めて。\n架空のタスク1",
      },
      expect.objectContaining({ kind: "next-task", taskId: "T-2" }),
    ])
  })

  it("終えたタスクを待っていた後続のタスクは「後続のタスク」として3件まで並べ、ほかのタスクを足さない", () => {
    expect(taskIdsOf(stepsOf("finished", [...followUps, ...candidates]))).toEqual([
      "後続のタスク:F-1",
      "後続のタスク:F-2",
      "後続のタスク:F-3",
    ])
  })

  it("後続のタスクが2件に満たなければ、ほかのタスクで2件まで埋める", () => {
    expect(taskIdsOf(stepsOf("finished", [...followUps.slice(0, 1), ...candidates]))).toEqual([
      "後続のタスク:F-1",
      "次のタスク:T-1",
    ])
  })

  it("止めたタスクとタスクに紐付かないレポートには出さない", () => {
    expect(stepsOf("stopped").some((step) => step.kind === "next-task")).toBe(false)
    expect(stepsOf("no-task")).toEqual([])
  })

  it("候補が無ければ出さない", () => {
    expect(stepsOf("finished", [])).toEqual([])
  })
})

describe("buildNextSteps の書き手の勧め（根の nextSteps）", () => {
  const root = (
    nextSteps: { name: string; draft: string; reason?: string }[],
  ): A2uiReportComponent => ({
    id: "root",
    component: "Report",
    children: ["s1"],
    nextSteps,
  })

  it("書いた順に、種類の語を書き手の name にした札になり、続けるのあと・確かめるの前に並ぶ", () => {
    const steps = buildNextSteps({
      components: [
        root([
          { name: "架空の直し", draft: "架空の隣の不具合も直して。" },
          { name: "架空の撮影", draft: "架空の狭い幅でも撮って。" },
        ]),
        options,
        claims([claim("inferred", "")]),
      ],
      sessionRemaining: none,
    })

    expect(steps.map((step) => step.kind)).toEqual([
      "continue",
      "suggestion",
      "suggestion",
      "verify",
      "alternative",
    ])
    expect(steps[1]).toEqual({
      kind: "suggestion",
      kindLabel: "架空の直し",
      label: "架空の隣の不具合も直して。",
      note: "",
      draft: "架空の隣の不具合も直して。",
    })
  })

  it("「続ける」と同じ下書きの勧めは、「続ける」の代わりに1枚だけ「続ける」の位置に出る", () => {
    const steps = buildNextSteps({
      components: [
        root([
          { name: "架空の撮影", draft: "架空の狭い幅でも撮って。" },
          { name: "架空の着手", draft: " 架空の手順を書いて。 ", reason: "架空の理由。" },
        ]),
      ],
      sessionRemaining: { kind: "remaining", text: "架空の残り", request: "架空の手順を書いて。" },
      outcome: "finished",
    })

    expect(steps.map((step) => [step.kind, step.kindLabel])).toEqual([
      ["suggestion", "架空の着手"],
      ["suggestion", "架空の撮影"],
    ])
    expect(steps[0]).toMatchObject({ draft: "架空の手順を書いて。", reason: "架空の理由。" })
  })

  it("下書きが「続ける」と違う勧めだけなら、「続ける」も勧めもそのまま出る", () => {
    const steps = buildNextSteps({
      components: [root([{ name: "架空の着手", draft: "架空の手順を書いてから撮って。" }])],
      sessionRemaining: { kind: "remaining", text: "架空の残り", request: "架空の手順を書いて。" },
    })

    expect(steps.map((step) => step.kind)).toEqual(["continue", "suggestion"])
  })

  it("taskId で指したタスクは勧めに畳まれて札が出ず、taskId の無い勧めは文に ID があっても札を畳まない", () => {
    const stepsOf = (suggestion: { name: string; draft: string; taskId?: string }) =>
      buildNextSteps({
        components: [root([suggestion])],
        sessionRemaining: none,
        outcome: "finished",
        nextTasks: [
          { id: "F-1", summary: "架空の後続1", followUp: true },
          { id: "T-1", summary: "架空のタスク1", followUp: false },
        ],
      }).map((step) => [step.kind, step.kindLabel])

    expect(stepsOf({ name: "架空の着手", draft: "F-1 を進めて", taskId: " F-1 " })).toEqual([
      ["suggestion", "架空の着手"],
      ["next-task", "次のタスク"],
    ])
    expect(stepsOf({ name: "架空の調べ", draft: "F-1 の結果を踏まえて T-1 を直して" })).toEqual([
      ["suggestion", "架空の調べ"],
      ["next-task", "後続のタスク"],
      ["next-task", "次のタスク"],
    ])
  })

  it("未確認の項目と同じ対象を指す勧めがあっても、勧めと「確かめる」の両方が出る", () => {
    const steps = buildNextSteps({
      components: [
        root([{ name: "架空の調査", draft: "架空の主張 unverified の理由を調べて。" }]),
        claims([claim("unverified", "架空の手順")]),
      ],
      sessionRemaining: none,
    })

    expect(steps.map((step) => step.kind)).toEqual(["suggestion", "verify"])
    expect(steps[1]).toMatchObject({
      note: "1. 架空の主張 unverified",
      draft: "次の点を確かめて。\n1. 架空の主張 unverified\n   確かめ方: 架空の手順",
    })
  })

  it("種類の語か依頼の文が空の勧めは出さない", () => {
    const steps = buildNextSteps({
      components: [
        root([
          { name: " ", draft: "架空の依頼をして。" },
          { name: "架空の種類", draft: "" },
        ]),
      ],
      sessionRemaining: none,
    })

    expect(steps).toEqual([])
  })

  it("書き手の理由は前後の空白を落として勧めの札にだけ渡り、ほかの札は理由の欄を持たない", () => {
    const steps = buildNextSteps({
      components: [
        root([
          { name: "架空の直し", draft: "架空の隣も直して。", reason: "  架空の同じ原因が残る。 " },
        ]),
        options,
        claims([claim("inferred", "")]),
      ],
      sessionRemaining: { kind: "remaining", text: "架空の残り" },
      outcome: "stopped",
    })

    expect(steps.map((step) => step.kind)).toEqual([
      "resume",
      "suggestion",
      "verify",
      "alternative",
    ])
    expect(steps.find((step) => step.kind === "suggestion")).toMatchObject({
      reason: "架空の同じ原因が残る。",
    })
    for (const derived of steps.filter((step) => step.kind !== "suggestion")) {
      expect(derived).not.toHaveProperty("reason")
    }
  })

  it("理由の無い勧めと空白だけの理由の勧めは、理由の欄を持たない", () => {
    const steps = buildNextSteps({
      components: [
        root([
          { name: "架空の直し", draft: "架空の隣も直して。" },
          { name: "架空の撮影", draft: "架空の狭い幅でも撮って。", reason: "  " },
        ]),
      ],
      sessionRemaining: none,
    })

    expect(steps).toHaveLength(2)
    for (const step of steps) {
      expect(step).not.toHaveProperty("reason")
    }
  })
})
