import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  useWorkStripSegmentList,
  type WorkStripSegmentView,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/hooks/use-work-strip-segment-list.ts"
import { useWorkStrip } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/hooks/use-work-strip.ts"
import { useMainViewContent } from "../../../../../../../../src/browser/components/page/conversation/stores/main-view-content.ts"
import {
  useReadingSection,
  type ReadingSection,
} from "../../../../../../../../src/browser/stores/reading-section.ts"
import type { SessionEvent } from "../../../../../../../../src/shared/session/session-event.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../../../src/shared/session/session-state.ts"
import { requestEvent } from "../../../../../../../fixture/session-event.ts"
import { checkedTaskId } from "../../../../../../../fixture/task-id.ts"
import { checkedToolUseId } from "../../../../../../../fixture/tool-use-id.ts"
import {
  activityTextAt,
  foldTimed,
  permissionPending,
  plan,
  workRequest,
  START,
  stripAt,
} from "../../../../../../../fixture/work-strip.ts"
import { stubPhoneWidth } from "../../../../../../phone-width.ts"
import { putSession } from "../../../../../../session-store.ts"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/** 直前の `stripAt` が置いたセッションの、下線の区間。 */
function segmentsNow(): readonly WorkStripSegmentView[] {
  const track = renderHook(() => useWorkStripSegmentList()).result.current
  return track.kind === "shown" ? track.segments : []
}

function bashStarted(id: string): SessionEvent {
  return {
    kind: "tool-started",
    toolUseId: checkedToolUseId(id),
    name: "Bash",
    input: { command: "架空のコマンド" },
    parentToolUseId: undefined,
  }
}

describe("useWorkStrip（時刻に依るもの）", () => {
  it("走っている手順の要約に、その手順が始まってからの秒を添え、全体の詳細の下端は依頼からの経過", () => {
    const state = foldTimed([
      [workRequest, START],
      [plan, START + 1_000],
      [bashStarted("toolu_1"), START + 60_000],
    ])

    const strip = stripAt(state, START + 72_000)

    expect(strip.kind).toBe("working")
    expect(activityTextAt(state, START + 72_000)).toBe("Bash  架空のコマンド · 12秒")
    expect(strip.kind === "working" && strip.steps.elapsedLabel).toBe("経過 1分12秒")
  })

  it("答え待ちのあいだも作業中のままで、今の区間が答え待ちになる", () => {
    const state = foldTimed([
      [workRequest, START],
      [plan, START + 1_000],
      [bashStarted("toolu_ask"), START + 10_000],
      [permissionPending("toolu_ask"), START + 11_000],
    ])

    const strip = stripAt(state, START + 18_000)

    expect(strip.kind).toBe("working")
    expect(segmentsNow().map((segment) => segment.state)).toEqual(["asking", "upcoming"])
  })

  it("ターンが終わってレポートに入れ替わると、右端は終わった時刻で止まった所要", () => {
    const state = foldTimed([
      [workRequest, START],
      [plan, START + 1_000],
      [{ ...plan, current: 2 }, START + 100_000],
      [{ kind: "turn-finished", outcome: { kind: "completed" } }, START + 125_000],
    ])

    const strip = stripAt(state, START + 600_000)

    expect(strip).toMatchObject({
      kind: "finished",
      headLabel: "できました",
      steps: { elapsedLabel: "所要 2分05秒" },
    })
  })

  it("範囲が pending のあいだは、前のフェーズだけを数え、範囲の先頭から後ろの丸は、どちらも「…」にする", () => {
    const pending: SessionEvent = {
      ...plan,
      delegatedRange: { kind: "pending", first: 1 },
      phases: ["架空の計画", "架空のフェーズ", "架空のレビュー"],
    }
    const strip = stripAt(
      foldTimed([
        [workRequest, START],
        [pending, START + 1_000],
      ]),
      START + 5_000,
    )

    expect(strip).toMatchObject({
      kind: "working",
      headLabel: "架空の計画",
      steps: { elapsedLabel: "経過 5秒" },
    })
    expect(segmentsNow().flatMap((segment) => segment.phases.map((phase) => phase.mark))).toEqual([
      "1",
      "…",
      "1",
    ])
  })

  it("範囲があれば、群の先頭の区間に群の名を付ける", () => {
    const ranged: SessionEvent = {
      ...plan,
      delegatedRange: { kind: "range", first: 1, count: 2 },
      phases: [
        "架空の計画",
        "架空のフェーズA",
        "架空のフェーズB",
        "架空のレビュー",
        "架空のマージ",
      ],
      current: 3,
      phaseSummary: "架空のまとめ。",
    }
    const strip = stripAt(
      foldTimed([
        [workRequest, START],
        [ranged, START + 1_000],
      ]),
      START + 5_000,
    )

    expect(strip).toMatchObject({ kind: "working" })
    expect(segmentsNow().map((segment) => segment.spanName)).toEqual(["前", "本", "", "後", ""])
    expect(segmentsNow().flatMap((segment) => segment.phases.map((phase) => phase.mark))).toEqual([
      "✓",
      "✓",
      "✓",
      "1",
      "2",
    ])
  })

  it("範囲の中が全部済んで外のフェーズが残ったまま閉じたら、結果の見出しは全部のフェーズで数える", () => {
    const ranged: SessionEvent = {
      ...plan,
      delegatedRange: { kind: "range", first: 1, count: 2 },
      phases: ["架空の計画", "架空のフェーズA", "架空のフェーズB", "架空のレビュー"],
    }
    const closed = (current: number) =>
      stripAt(
        foldTimed([
          [workRequest, START],
          [{ ...ranged, current }, START + 1_000],
          [{ kind: "turn-finished", outcome: { kind: "completed" } }, START + 5_000],
        ]),
        START + 6_000,
      )

    expect(closed(3)).toMatchObject({ kind: "finished", headLabel: "止めました" })
    expect(closed(4)).toMatchObject({ kind: "finished", headLabel: "できました" })
  })

  it("閉じたあとの続きのターンが走っているあいだは、済み具合でなく今のフェーズの名前を出す", () => {
    vi.spyOn(Temporal.Now, "instant").mockReturnValue(
      Temporal.Instant.fromEpochMilliseconds(START + 7_000),
    )
    putSession(
      foldTimed([
        [workRequest, START],
        [{ ...plan, current: 1 }, START + 1_000],
        [{ kind: "turn-finished", outcome: { kind: "completed" } }, START + 5_000],
        [{ kind: "turn-resumed" }, START + 6_000],
      ]),
    )
    act(() => {
      useMainViewContent.setState({ content: { kind: "report", exchange: 1, arrived: true } })
    })
    const strip = renderHook(() => useWorkStrip()).result.current

    expect(strip).toMatchObject({
      kind: "finished",
      result: "working",
      headLabel: "架空のフェーズB",
    })
  })

  it("委譲中に送った補足メッセージのあいだも、親のワークプラン・今のフェーズ・依頼からの経過を出し続ける", () => {
    const state = foldTimed([
      [workRequest, START],
      [plan, START + 1_000],
      [{ ...plan, current: 1, phaseSummary: "架空のまとめ。" }, START + 2_000],
      [
        {
          kind: "background-tasks-changed",
          tasks: [
            { taskId: checkedTaskId("fictional-task"), kind: "agent", description: "架空の委譲" },
          ],
        },
        START + 3_000,
      ],
      [{ kind: "turn-finished", outcome: { kind: "completed" } }, START + 4_000],
      [{ kind: "aside", text: "架空の問い", images: [], documents: [] }, START + 60_000],
      [{ kind: "speech", text: "架空の答え", expression: "default" }, START + 61_000],
    ])

    const strip = stripAt(state, START + 72_000)

    expect(strip).toMatchObject({
      kind: "working",
      headLabel: "架空のフェーズB",
      steps: { elapsedLabel: "経過 1分12秒" },
    })
    expect(segmentsNow()).toHaveLength(2)
  })
})

describe("useWorkStrip（バックグラウンドタスクの区画）", () => {
  const backgroundEvent: SessionEvent = {
    kind: "background-tasks-changed",
    tasks: [{ taskId: checkedTaskId("fictional-task"), kind: "shell", description: "架空の常駐" }],
  }

  it("バックグラウンドで動くものが1件以上あれば、ターンが走っていても区画を出す", () => {
    const state = foldTimed([
      [workRequest, START],
      [plan, START + 1_000],
      [backgroundEvent, START + 2_000],
    ])

    const strip = stripAt(state, START + 5_000)

    expect(strip.kind === "working" && strip.steps.backgroundList).toEqual({
      kind: "tasks",
      headingLabel: "バックグラウンドタスク（1 件）",
      tasks: [{ key: "fictional-task", kindLabel: "シェル", description: "架空の常駐" }],
    })
  })

  it("バックグラウンドで動くものが0件なら区画を出さない", () => {
    const state = foldTimed([
      [workRequest, START],
      [plan, START + 1_000],
    ])

    const strip = stripAt(state, START + 5_000)

    expect(strip.kind === "working" && strip.steps.backgroundList).toEqual({ kind: "none" })
  })
})

describe("useWorkStrip（並列のフェーズ）", () => {
  const groupedPlan = (current: number, finishedInGroup: readonly string[]): SessionEvent => ({
    kind: "work-plan",
    delegatedRange: { kind: "none" },
    skippedPhases: [],
    awaitingSummary: { kind: "none" },
    phaseIds: [],
    phases: ["架空のフェーズA", ["架空のフェーズB", "架空のフェーズC"]],
    current,
    finishedInGroup,
    phaseSummary: current > 0 || finishedInGroup.length > 0 ? "架空のまとめ。" : "",
  })

  it("並列のフェーズは配列を区間1つにまとめ、今のフェーズが2つなら頭の字と位置をつなぐ", () => {
    const state = foldTimed([
      [workRequest, START],
      [groupedPlan(1, []), START + 1_000],
    ])

    const strip = stripAt(state, START + 5_000)

    expect(strip).toMatchObject({
      kind: "working",
      headLabel: "架空のフェーズB・架空のフェーズC",
      steps: { elapsedLabel: "経過 5秒" },
    })
    expect(segmentsNow()).toMatchObject([
      { parallelLabel: "", phases: [{ mark: "✓", state: "done" }] },
      {
        parallelLabel: "並列 2–3",
        label: "フェーズ 2/2 架空のフェーズB・架空のフェーズC（いま）",
        phases: [
          { mark: "2", state: "current" },
          { mark: "3", state: "current" },
        ],
      },
    ])
  })

  it("後ろのフェーズから済ませると、済んだ丸だけが ✓ になり、今のフェーズは残った1つ", () => {
    const state = foldTimed([
      [workRequest, START],
      [groupedPlan(1, []), START + 1_000],
      [groupedPlan(1, ["架空のフェーズC"]), START + 2_000],
    ])

    const strip = stripAt(state, START + 5_000)

    expect(strip).toMatchObject({
      headLabel: "架空のフェーズB",
      steps: { elapsedLabel: "経過 5秒" },
    })
    expect(segmentsNow()[1]).toMatchObject({
      phases: [
        { mark: "2", state: "current" },
        { mark: "✓", state: "done" },
      ],
    })
  })

  it("重なって走ったフェーズがあっても、右端の所要はフェーズの和ではなく依頼の壁時計", () => {
    const state = foldTimed([
      [workRequest, START],
      [groupedPlan(0, []), START + 1_000],
      [groupedPlan(1, []), START + 10_000],
      [groupedPlan(1, ["架空のフェーズC"]), START + 40_000],
      [groupedPlan(2, []), START + 50_000],
      [{ kind: "turn-finished", outcome: { kind: "completed" } }, START + 60_000],
    ])

    expect(stripAt(state, START + 600_000)).toMatchObject({
      kind: "finished",
      headLabel: "できました",
      steps: { elapsedLabel: "所要 1分00秒" },
    })
  })
})

describe("useWorkStrip（`/clear` の依頼）", () => {
  it.each([
    [
      "依頼の先頭トークンがちょうど `/clear` なら、文は「会話を片付けている」",
      "/clear",
      "会話を片付けている",
    ],
    ["`/clear-foo` のような別名では、文は「考えている」のまま", "/clear-foo", "考えている"],
  ])("%s", (_name, request, expected) => {
    const state = foldTimed([[requestEvent(request), START]])

    expect(activityTextAt(state, START + 5_000)).toBe(expected)
  })
})

describe("useWorkStrip（読んでいる節）", () => {
  afterEach(() => {
    useReadingSection.getState().clear()
  })

  function readingLabelWith(
    section: ReadingSection,
    outlineCollapsed: boolean,
  ): string | undefined {
    useReadingSection.setState(
      section.kind === "shown"
        ? {
            headings: [{ level: "section", text: section.text }],
            activeIndex: 0,
            reached: true,
            outlineCollapsed,
          }
        : { headings: [], activeIndex: 0, reached: false, outlineCollapsed },
    )
    const state = foldTimed([[workRequest, START]])
    const strip = stripAt(state, START + 5_000)
    return strip.kind === "none" ? undefined : strip.readingLabel
  }

  it.each([
    [
      "列を畳んでいて節があれば「いま: <節>」を持つ",
      { kind: "shown", text: "変わったこと" },
      true,
      "いま: 変わったこと",
    ],
    ["列が開いていれば出さない", { kind: "shown", text: "変わったこと" }, false, ""],
    ["節が無ければ出さない", { kind: "none" }, true, ""],
  ] as const)("%s", (_name, section, outlineCollapsed, expected) => {
    expect(readingLabelWith(section, outlineCollapsed)).toBe(expected)
  })
})

describe("useWorkStrip（ワークプランが届く前）", () => {
  it("送った直後から、位置の無い帯を作業中の見出しで出す", () => {
    const state = foldTimed([[workRequest, START]])

    const strip = stripAt(state, START + 12_000)

    expect(strip).toMatchObject({
      kind: "working",
      result: "working",
      headLabel: "作業中",
      steps: { elapsedLabel: "経過 12秒" },
    })
  })

  it("本文が1つも無いまま閉じたら、帯ごと消す", () => {
    const state = foldTimed([
      [workRequest, START],
      [{ kind: "turn-finished", outcome: { kind: "completed" } }, START + 5_000],
    ])

    expect(stripAt(state, START + 6_000)).toEqual({ kind: "none" })
  })
})

describe("useWorkStrip（出す場面と出さない場面）", () => {
  it("迎える場面では帯ごと出さない", () => {
    expect(stripAt(INITIAL_SESSION_STATE, START)).toEqual({ kind: "none" })
  })

  it("依頼の記録が無いまま続きのターンが走っているあいだは、帯ごと出さない", () => {
    const state = foldTimed([[{ kind: "turn-resumed" }, START]])

    expect(stripAt(state, START + 5_000)).toEqual({ kind: "none" })
  })

  it("狭い画面でも帯は出し、数えているあいだは経過の語を落とす", () => {
    stubPhoneWidth(true)
    const state = foldTimed([[workRequest, START]])

    expect(stripAt(state, START + 12_000)).toMatchObject({
      kind: "working",
      steps: { elapsedLabel: "12秒" },
    })
  })
})

describe("useWorkStrip（目安の残り）", () => {
  const threePhases = (current: number): SessionEvent => ({
    ...plan,
    phases: ["架空のフェーズA", "架空のフェーズB", "架空のフェーズC"],
    current,
  })

  // フェーズAが 120 秒、フェーズBが 120 秒で済み、フェーズC が今。
  const afterTwoPhases = foldTimed([
    [workRequest, START],
    [threePhases(0), START],
    [threePhases(1), START + 120_000],
    [threePhases(2), START + 240_000],
  ])
  const afterOnePhase = foldTimed([
    [workRequest, START],
    [threePhases(0), START],
    [threePhases(1), START + 120_000],
  ])

  function estimateAt(state: Parameters<typeof stripAt>[0], now: number): unknown {
    const strip = stripAt(state, now)
    return strip.kind === "working" ? strip.estimate : strip.kind
  }

  it("済んだ区間があれば、残りの区間の数と済んだ所要から出す", () => {
    expect(estimateAt(afterOnePhase, START + 120_000)).toEqual({ kind: "shown", low: 4, high: 5 })
  })

  it("同じ分のうちは時計が進んでも変わらず、分が替わると変わる", () => {
    const at = (seconds: number) => estimateAt(afterOnePhase, START + 120_000 + seconds * 1000)

    expect(at(59)).toEqual(at(0))
    expect(at(60)).toEqual({ kind: "shown", low: 3, high: 4 })
  })

  it("フェーズが替わると、残りの区間の数が替わって変わる", () => {
    expect(estimateAt(afterTwoPhases, START + 240_000)).toEqual({ kind: "shown", low: 2, high: 3 })
  })

  it("済んだ区間が無いあいだは出さない", () => {
    const state = foldTimed([
      [workRequest, START],
      [threePhases(0), START],
    ])

    expect(estimateAt(state, START + 30_000)).toEqual({ kind: "none" })
  })

  it("答え待ちでは出さない", () => {
    const state = foldTimed([
      [workRequest, START],
      [threePhases(0), START],
      [threePhases(1), START + 120_000],
      [permissionPending("toolu_ask"), START + 130_000],
    ])

    expect(estimateAt(state, START + 140_000)).toEqual({ kind: "none" })
  })

  it("ターンが終わったあとの帯（finished）は出さない", () => {
    const state = foldTimed([
      [workRequest, START],
      [threePhases(0), START],
      [threePhases(1), START + 120_000],
      [{ kind: "turn-finished", outcome: { kind: "completed" } }, START + 130_000],
    ])
    const strip = stripAt(state, START + 140_000)

    expect(strip.kind === "finished" ? strip.estimate : strip.kind).toEqual({ kind: "none" })
  })
})
