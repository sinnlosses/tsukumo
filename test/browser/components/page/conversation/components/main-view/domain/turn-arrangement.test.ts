import { describe, expect, it } from "vitest"

import {
  progressFoldSummary,
  type ProgressEntry,
} from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/turn-arrangement.ts"
import type {
  MainViewAside,
  MainViewPhaseLabel,
  MainViewQuestion,
  MainViewStep,
} from "../../../../../../../../src/browser/domain/main-view/main-view-shape.ts"
import { checkedLaneTaskId } from "../../../../../../../fixture/lane.ts"

type StepShape = {
  readonly kind: "interim" | "final" | "empty"
  readonly finishedPhase: MainViewPhaseLabel
  readonly questions: readonly MainViewQuestion[]
  readonly asides: readonly MainViewAside[]
}

const NO_PHASE = { kind: "none" } as const satisfies MainViewPhaseLabel

const PLAIN = {
  finishedPhase: NO_PHASE,
  questions: [],
  asides: [],
} as const satisfies Omit<StepShape, "kind">

function step(id: number, shape: StepShape): MainViewStep {
  return {
    id,
    body:
      shape.kind === "empty"
        ? { kind: "none" }
        : {
            kind: "text",
            report: { kind: "markdown", markdown: `本文${String(id)}` },
            firstLine: `先頭${String(id)}`,
            task: { kind: "none" },
            finishedPhase: shape.finishedPhase,
            changeSummary: { kind: "none" },
          },
    origin: { kind: "none" },
    mark: shape.kind === "interim" ? "interim-folded" : shape.kind === "final" ? "final" : "plain",
    actions: shape.questions,
    asides: shape.asides,
  }
}

function question(toolUseId: string): MainViewQuestion {
  return {
    kind: "question",
    toolUseId,
    questions: [],
    answers: [],
    briefs: [],
    imageSizes: [],
    unshelvedImages: [],
  }
}

function aside(text: string): MainViewAside {
  return { text, answer: { kind: "waiting" } }
}

function phase(label: string, duration: number | "unknown"): MainViewPhaseLabel {
  return {
    kind: "phase",
    label,
    duration:
      duration === "unknown" ? { kind: "unknown" } : { kind: "known", milliseconds: duration },
    skipped: false,
  }
}

function summaryOf(steps: readonly MainViewStep[], questions: readonly string[] = []): string {
  return progressFoldSummary([
    ...steps.map((entry): ProgressEntry => ({ kind: "interim", step: entry })),
    ...questions.map((id): ProgressEntry => ({ kind: "question", entry: question(id) })),
  ])
}

describe("progressFoldSummary", () => {
  it("質問の記録があれば、件数のあとに「 · 質問 m 件」が付き、n は中間レポートの数のまま", () => {
    expect(summaryOf([step(0, { kind: "interim", ...PLAIN })], ["q0", "q1"])).toBe(
      "経過 1 件 · 質問 2 件",
    )
    expect(summaryOf([], ["q0"])).toBe("経過 0 件 · 質問 1 件")
  })

  it("セリフがあれば件数のあとに「 · セリフ s 件」が付き、0 件なら出ない", () => {
    expect(
      progressFoldSummary([
        { kind: "speech" },
        { kind: "speech" },
        { kind: "question", entry: question("q0") },
        { kind: "aside-post" },
      ]),
    ).toBe("経過 0 件 · セリフ 2 件 · 質問 1 件 · 補足 1 件")
    expect(progressFoldSummary([{ kind: "question", entry: question("q0") }])).toBe(
      "経過 0 件 · 質問 1 件",
    )
  })

  it("質問があっても、フェーズのまとめの所要は後ろに添える", () => {
    expect(
      summaryOf(
        [step(0, { kind: "interim", ...PLAIN, finishedPhase: phase("1/1 架空のフェーズ", 9_000) })],
        ["q0"],
      ),
    ).toBe("経過 1 件 · 質問 1 件 · 所要 9秒（1/1 架空のフェーズ 9秒）")
  })

  it("補足メッセージがあれば、件数は欄の中の件数で「 · 補足 k 件」が付く", () => {
    const asides: ProgressEntry = {
      kind: "asides",
      asides: [aside("a"), aside("b")],
    }
    expect(progressFoldSummary([asides])).toBe("経過 0 件 · 補足 2 件")
    expect(
      progressFoldSummary([
        {
          kind: "interim",
          step: step(0, {
            kind: "interim",
            ...PLAIN,
            finishedPhase: phase("1/1 架空のフェーズ", 9_000),
          }),
        },
        { kind: "question", entry: question("q0") },
        asides,
      ]),
    ).toBe("経過 1 件 · 質問 1 件 · 補足 2 件 · 所要 9秒（1/1 架空のフェーズ 9秒）")
  })

  it("フェーズのまとめが無ければ件数だけ", () => {
    expect(
      summaryOf([step(0, { kind: "interim", ...PLAIN }), step(1, { kind: "interim", ...PLAIN })]),
    ).toBe("経過 2 件")
  })

  it("フェーズのまとめがあれば、合計の所要とフェーズごとの所要を届いた順に添える", () => {
    expect(
      summaryOf([
        step(0, { kind: "interim", ...PLAIN, finishedPhase: phase("1/3 今の形を調べる", 9_000) }),
        step(1, { kind: "interim", ...PLAIN, finishedPhase: phase("2/3 読み口を作る", 72_000) }),
        step(2, { kind: "interim", ...PLAIN, finishedPhase: phase("3/3 検証", 44_000) }),
      ]),
    ).toBe(
      "経過 3 件 · 所要 2分05秒（1/3 今の形を調べる 9秒 · 2/3 読み口を作る 1分12秒 · 3/3 検証 44秒）",
    )
  })

  it("測れなかったフェーズが混じれば合計を出さず、そのフェーズは「不明」", () => {
    expect(
      summaryOf([
        step(0, { kind: "interim", ...PLAIN, finishedPhase: phase("1/2 架空のフェーズA", 3_000) }),
        step(1, {
          kind: "interim",
          ...PLAIN,
          finishedPhase: phase("2/2 架空のフェーズB", "unknown"),
        }),
      ]),
    ).toBe("経過 2 件（1/2 架空のフェーズA 3秒 · 2/2 架空のフェーズB 不明）")
  })

  it("飛ばしたフェーズは所要の前に「飛ばした」を添える", () => {
    expect(
      summaryOf([
        step(0, {
          kind: "interim",
          ...PLAIN,
          finishedPhase: {
            kind: "phase",
            label: "1/1 架空のフェーズ",
            duration: { kind: "known", milliseconds: 0 },
            skipped: true,
          },
        }),
      ]),
    ).toBe("経過 1 件 · 所要 0秒（1/1 架空のフェーズ 飛ばした 0秒）")
  })

  it("レーンのフェーズは見出しの頭にタスク ID が付き、同じ番号の2本を一覧で見分けられる", () => {
    const laned = (taskId: string): MainViewPhaseLabel => ({
      kind: "phase",
      label: "1/2 架空のフェーズ",
      duration: { kind: "known", milliseconds: 3_000 },
      skipped: false,
      lane: { taskId: checkedLaneTaskId(taskId), edge: "solid" },
    })

    expect(
      summaryOf([
        step(0, { kind: "interim", ...PLAIN, finishedPhase: laned("T-a") }),
        step(1, { kind: "interim", ...PLAIN, finishedPhase: laned("T-b") }),
      ]),
    ).toBe("経過 2 件 · 所要 6秒（T-a 1/2 架空のフェーズ 3秒 · T-b 1/2 架空のフェーズ 3秒）")
  })
})
