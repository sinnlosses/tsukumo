import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { UsageReviewCard } from "../../../../../../../src/browser/components/page/token-usage/components/usage-review-card/usage-review-card.tsx"
import type {
  UsageReviewResultProposalView,
  UsageReviewStageView,
  UseUsageReviewResult,
} from "../../../../../../../src/browser/components/page/token-usage/hooks/use-usage-review.ts"

/**
 * 見た目だけを測る（`useUsageReview` は素通しなので、フィクスチャは手で書いた
 * 架空の値をそのまま渡す）。
 */

afterEach(() => {
  cleanup()
})

const FIXTURE_FACE = { url: undefined, alt: "" }

function getAllText(container: HTMLElement, selector: string): string[] {
  return [...container.querySelectorAll(selector)].map((node) => node.textContent ?? "")
}

/** 提案のカードが見る新しい欄の、架空の値。 */
const FIXTURE_PROPOSAL_DETAIL = {
  category: "setting",
  change: "exampleSetting",
  estimate: {
    kind: "estimated",
    tokens: 1000,
    sharePct: 1.5,
    sharePctByPrice: 0.5,
    bound: "estimate",
    confidence: "medium",
  },
  loss: "架空の失うもの",
  evidence: { count: 3, unit: "session", days: 7 },
  source: { kind: "measured", value: "summarize_usage.py" },
  metric: { label: "架空の指標", unit: "%" },
} as const satisfies Partial<UsageReviewResultProposalView>

const IDLE_AVAILABLE: UseUsageReviewResult = {
  kind: "idle",
  face: FIXTURE_FACE,
  characterName: "唐傘",
  start: { kind: "available" },
  onStart: () => {},
  previousReview: { kind: "none" },
}

const FIXTURE_STAGES: readonly UsageReviewStageView[] = [
  {
    stage: "model",
    label: "モデルの使い分けを見る",
    status: "done",
    count: { kind: "shown", label: "4 モデル" },
  },
  {
    stage: "cache",
    label: "キャッシュの効き方を見る",
    status: "done",
    count: { kind: "shown", label: "読み 1.28M" },
  },
  {
    stage: "tool",
    label: "ツールの呼び方と結果の大きさを見る",
    status: "running",
    count: { kind: "shown", label: "16 種類" },
  },
  {
    stage: "context",
    label: "コンテキストの中身を見る",
    status: "pending",
    count: { kind: "none" },
  },
  { stage: "proposal", label: "見直し案をまとめる", status: "pending", count: { kind: "none" } },
]

describe("UsageReviewCard（ふだん）", () => {
  it("題はキャラクターの名前で組む", () => {
    const { getByText } = render(<UsageReviewCard review={IDLE_AVAILABLE} />)

    expect(getByText("唐傘に減らし方を見てもらう")).not.toBeNull()
  })

  it("ボタンを押すと依頼が1回送られる", () => {
    let started = 0
    const review: UseUsageReviewResult = { ...IDLE_AVAILABLE, onStart: () => (started += 1) }
    const { getByText } = render(<UsageReviewCard review={review} />)

    fireEvent.click(getByText("減らし方を見てもらう"))

    expect(started).toBe(1)
  })

  it("押せないあいだは「減らし方を見てもらう」が aria-disabled になり、理由が出る", () => {
    const review: UseUsageReviewResult = {
      ...IDLE_AVAILABLE,
      start: {
        kind: "blocked",
        reason: "いまターンが動いているので送れない。終わってからもう一度押す。",
      },
    }
    const { getByRole, getByText } = render(<UsageReviewCard review={review} />)

    expect(
      getByRole("button", { name: "減らし方を見てもらう" }).getAttribute("aria-disabled"),
    ).toBe("true")
    expect(
      getByText("いまターンが動いているので送れない。終わってからもう一度押す。"),
    ).not.toBeNull()
  })

  it("前回の提案が無いときはリンクが出ない", () => {
    const { queryByText } = render(<UsageReviewCard review={IDLE_AVAILABLE} />)

    expect(queryByText(/前回の提案/)).toBeNull()
  })

  it("前回の提案があるときは日付つきのリンクが出て、押すと開く関数が呼ばれる", () => {
    let opened = 0
    const review: UseUsageReviewResult = {
      ...IDLE_AVAILABLE,
      previousReview: { kind: "found", dateLabel: "09-16", onOpen: () => (opened += 1) },
    }
    const { getByText } = render(<UsageReviewCard review={review} />)

    const link = getByText("前回の提案（09-16）")
    expect(link).not.toBeNull()
    fireEvent.click(link)
    expect(opened).toBe(1)
  })
})

describe("UsageReviewCard（見直し中）", () => {
  const runningReview: UseUsageReviewResult = {
    kind: "running",
    face: FIXTURE_FACE,
    elapsedText: "24秒",
    speech: { kind: "said", text: "ツールの結果がでっかいのが気になるな…" },
    onInterrupt: () => {},
    stages: FIXTURE_STAGES,
  }

  it("フェーズの印は済 / 進行中 / 未着手で分かれ、数はモデル・キャッシュ・ツールの3フェーズだけに出る", () => {
    const { container, getByText } = render(<UsageReviewCard review={runningReview} />)

    const marks = [...container.querySelectorAll(".usage-review-stage-mark")].map(
      (node) => node.textContent,
    )
    expect(marks).toEqual(["✓", "✓", "…", "○", "○"])
    expect(getByText("4 モデル")).not.toBeNull()
    expect(getByText("読み 1.28M")).not.toBeNull()
    expect(getByText("16 種類")).not.toBeNull()
    expect(container.querySelectorAll(".usage-review-stage-count")).toHaveLength(3)
  })

  it("経過と直近のセリフが出て、「止める」を押すと interrupt が1回呼ばれる", () => {
    let interrupted = 0
    const review: UseUsageReviewResult = { ...runningReview, onInterrupt: () => (interrupted += 1) }
    const { getByText } = render(<UsageReviewCard review={review} />)

    expect(getByText("24秒")).not.toBeNull()
    expect(getByText("「ツールの結果がでっかいのが気になるな…」")).not.toBeNull()
    fireEvent.click(getByText("止める"))
    expect(interrupted).toBe(1)
  })

  it("まだセリフが無ければ、その行を出さない", () => {
    const review: UseUsageReviewResult = { ...runningReview, speech: { kind: "none" } }
    const { container } = render(<UsageReviewCard review={review} />)

    expect(container.querySelector(".usage-review-speech")).toBeNull()
  })
})

describe("UsageReviewCard（結果）", () => {
  const FIXTURE_PROPOSALS: readonly UsageReviewResultProposalView[] = [
    {
      key: "tool-result:Bash",
      ...FIXTURE_PROPOSAL_DETAIL,
      impact: "large",
      title: "Bash の出力を絞る",
      basis: "Bash を多く呼び、結果が大きい。",
      action: "head / tail / grep で必要な行だけ受け取る。",
      followUp: "delegate",
      onPrimary: () => {},
      onDismiss: () => {},
      run: { kind: "none" },
    },
    {
      key: "model-choice:",
      ...FIXTURE_PROPOSAL_DETAIL,
      impact: "medium",
      title: "長いセッションは区切る",
      basis: "キャッシュ読みが多い。",
      action: "タスクが一区切りしたら /compact する。",
      followUp: "task",
      onPrimary: () => {},
      onDismiss: () => {},
      run: { kind: "none" },
    },
  ]

  const resultReview: UseUsageReviewResult = {
    kind: "result",
    face: FIXTURE_FACE,
    characterName: "唐傘",
    reviewedAtLabel: "09-23 15:40",
    periodLabel: "直近 7 日",
    headline: "見てきたぞ！ 効きそうなのは 2 つ。",
    proposals: FIXTURE_PROPOSALS,
    effects: [],
    bursts: [],
    retry: { kind: "available" },
    onRetry: () => {},
    close: { kind: "none" },
  }

  it("提案の数だけ札が出て、効きめと主ボタンの文言が中身どおりになる", () => {
    const { container, getByText } = render(<UsageReviewCard review={resultReview} />)

    expect(container.querySelectorAll(".usage-review-proposal")).toHaveLength(2)
    expect(getByText("Bash の出力を絞る")).not.toBeNull()
    expect(getByText("長いセッションは区切る")).not.toBeNull()
    expect(getByText("大")).not.toBeNull()
    expect(getByText("中")).not.toBeNull()
    expect(getByText("唐傘に頼む")).not.toBeNull()
    expect(getByText("唐傘")).not.toBeNull()
    expect(getByText("タスクにする")).not.toBeNull()
    expect(getByText("09-23 15:40 · 直近 7 日")).not.toBeNull()
    expect(getByText("見てきたぞ！ 効きそうなのは 2 つ。")).not.toBeNull()
  })

  it("見出しの横に分類の札、常に見せる3行、畳みの中に残りの欄が出る", () => {
    const { container, getAllByText } = render(<UsageReviewCard review={resultReview} />)

    expect(getAllText(container, ".usage-review-proposal-category")[0]).toBe("設定 1 行")
    const lines = getAllText(container, ".usage-review-proposal-line")
    expect(lines[0]).toBe("減る見込み：1.5%（API 単価換算 0.5%） · 見込み · 確かさ 中")
    expect(lines[1]).toBe("失うもの：架空の失うもの")
    expect(lines[2]).toBe("やること：head / tail / grep で必要な行だけ受け取る。")
    expect(getAllByText("変えるもの・根拠・出典・確かめる数")).toHaveLength(2)
    const facts = [...container.querySelectorAll(".usage-review-facts")][0]
    expect([...(facts?.querySelectorAll("dt") ?? [])].map((term) => term.textContent)).toEqual([
      "変えるもの",
      "根拠の件数",
      "根拠",
      "出典",
      "確かめる数",
    ])
  })

  it("「自分でやった」の提案は頼む中身が無い旨の添え書きが出て、ボタンは主ボタン1つと「見送る」", () => {
    const first = FIXTURE_PROPOSALS.at(0)
    if (first === undefined) {
      throw new Error("提案のフィクスチャが空")
    }
    const review: UseUsageReviewResult = {
      ...resultReview,
      proposals: [{ ...first, followUp: "self" }],
    }
    const { getByText, queryByText } = render(<UsageReviewCard review={review} />)

    expect(getByText("自分でやった")).not.toBeNull()
    expect(queryByText("唐傘に頼む")).toBeNull()
    expect(getByText(/使い方の提案なので頼む中身は無い/)).not.toBeNull()
  })

  it("効果が届いていなければ「前に採用した提案のいま」を出さず、届いていれば採用時の値といまの値を1か所に出す", () => {
    const { queryByText } = render(<UsageReviewCard review={resultReview} />)
    expect(queryByText("前に採用した提案のいま")).toBeNull()
    cleanup()

    const withEffect: UseUsageReviewResult = {
      ...resultReview,
      effects: [
        {
          kind: "tool-result",
          target: "Bash",
          days: 7,
          currentValue: 3.1,
          adoption: {
            value: 9.8,
            metric: { label: "架空の指標", unit: "%" },
            adoptedAt: 0,
            via: "delegate",
          },
        },
      ],
    }
    const { getByText } = render(<UsageReviewCard review={withEffect} />)

    expect(getByText("前に採用した提案のいま")).not.toBeNull()
    expect(getByText("9.8% → 3.1%")).not.toBeNull()
    expect(getByText(/に唐傘に頼んだ/)).not.toBeNull()
  })

  it("名前が無いパックでは、題・主ボタンを名前なしで組み、名札を出さない", () => {
    const idle = render(
      <UsageReviewCard review={{ ...IDLE_AVAILABLE, characterName: undefined }} />,
    )
    // 題とボタンが同じ字になる。
    expect(idle.getAllByText("減らし方を見てもらう")).toHaveLength(2)
    cleanup()

    const { getByRole, getByText } = render(
      <UsageReviewCard review={{ ...resultReview, characterName: undefined }} />,
    )
    expect(getByRole("button", { name: "頼む" })).not.toBeNull()
    // 名札があれば、一言の直前に並ぶ。
    expect(getByText("見てきたぞ！ 効きそうなのは 2 つ。").previousElementSibling).toBeNull()
  })

  it("単発の大口が届いていれば末尾に1行出す", () => {
    const review: UseUsageReviewResult = {
      ...resultReview,
      bursts: [{ name: "架空のワークフロー", runs: 1, tokens: 3_400_000, sharePctByPrice: 11 }],
    }
    const { getByText } = render(<UsageReviewCard review={review} />)

    expect(getByText("架空のワークフロー を 1 回 · 3.40M トークン（期間の 11%）")).not.toBeNull()
  })

  it("主ボタンで依頼が1回送られ、「見送る」でコマンドが1回送られる", () => {
    let primaryCalled = 0
    let dismissCalled = 0
    const firstProposal = FIXTURE_PROPOSALS.at(0)
    if (firstProposal === undefined) {
      throw new Error("提案のフィクスチャが空")
    }
    const review: UseUsageReviewResult = {
      ...resultReview,
      proposals: [
        {
          ...firstProposal,
          onPrimary: () => (primaryCalled += 1),
          onDismiss: () => (dismissCalled += 1),
        },
      ],
    }
    const { getByRole } = render(<UsageReviewCard review={review} />)

    fireEvent.click(getByRole("button", { name: "唐傘に頼む" }))
    fireEvent.click(getByRole("button", { name: "見送る" }))

    expect(primaryCalled).toBe(1)
    expect(dismissCalled).toBe(1)
  })

  it("提案が0件のときは一言だけ出る", () => {
    const review: UseUsageReviewResult = { ...resultReview, proposals: [] }
    const { getByText, container } = render(<UsageReviewCard review={review} />)

    expect(getByText("いま出せる提案は無い。")).not.toBeNull()
    expect(container.querySelectorAll(".usage-review-proposal")).toHaveLength(0)
  })

  it("もう一度見てもらうを押すと retry が1回呼ばれる", () => {
    let retried = 0
    const review: UseUsageReviewResult = { ...resultReview, onRetry: () => (retried += 1) }
    const { getByRole } = render(<UsageReviewCard review={review} />)

    fireEvent.click(getByRole("button", { name: "もう一度見てもらう" }))

    expect(retried).toBe(1)
  })

  it("押せないときは主ボタンともう一度見てもらうが押せず、理由が出る", () => {
    const review: UseUsageReviewResult = {
      ...resultReview,
      retry: { kind: "blocked", reason: "架空の押せない理由。" },
    }
    const { getByRole, getByText, getAllByRole } = render(<UsageReviewCard review={review} />)

    for (const name of ["もう一度見てもらう", "唐傘に頼む"]) {
      expect(getByRole("button", { name }).getAttribute("aria-disabled")).toBe("true")
    }
    expect(getByText("架空の押せない理由。")).not.toBeNull()
    for (const dismiss of getAllByRole("button", { name: "見送る" })) {
      expect(dismiss.getAttribute("aria-disabled")).not.toBe("true")
    }
  })

  it("「前回の提案」から開いたときだけ「閉じる」が出て、押すと close が1回呼ばれる", () => {
    const { queryByText } = render(<UsageReviewCard review={resultReview} />)
    expect(queryByText("閉じる")).toBeNull()

    let closed = 0
    const withClose: UseUsageReviewResult = {
      ...resultReview,
      close: { kind: "shown", onClose: () => (closed += 1) },
    }
    const { getByText } = render(<UsageReviewCard review={withClose} />)

    fireEvent.click(getByText("閉じる"))
    expect(closed).toBe(1)
  })
})

describe("UsageReviewCard（提案の実行の様子）", () => {
  const proposal: UsageReviewResultProposalView = {
    key: "tool-result:Bash",
    ...FIXTURE_PROPOSAL_DETAIL,
    impact: "large",
    title: "架空の見出し",
    basis: "架空の根拠。",
    action: "架空のやること。",
    followUp: "delegate",
    onPrimary: () => {},
    onDismiss: () => {},
    run: { kind: "none" },
  }
  const withRun = (run: UsageReviewResultProposalView["run"]): UseUsageReviewResult => ({
    kind: "result",
    face: FIXTURE_FACE,
    characterName: "唐傘",
    reviewedAtLabel: "09-23 15:40",
    periodLabel: "直近 7 日",
    headline: "架空の一言。",
    effects: [],
    bursts: [],
    proposals: [
      { ...proposal, run },
      { ...proposal, key: "model-choice:", title: "架空の別の札" },
    ],
    retry: { kind: "available" },
    onRetry: () => {},
    close: { kind: "none" },
  })

  it("頼んでいない札には実行の様子の行を出さない", () => {
    const { container } = render(<UsageReviewCard review={withRun({ kind: "none" })} />)

    expect(container.querySelector(".usage-review-proposal-run")).toBeNull()
  })

  it("頼んでいる札にだけ、頼んでいる・経過・セリフ・止めるが出て、止めるで interrupt が1回呼ばれる", () => {
    let interrupted = 0
    const { container, getByText } = render(
      <UsageReviewCard
        review={withRun({
          kind: "running",
          elapsedText: "0:42",
          speech: { kind: "said", text: "架空のセリフ" },
          onInterrupt: () => (interrupted += 1),
        })}
      />,
    )

    expect(container.querySelectorAll(".usage-review-proposal-run")).toHaveLength(1)
    expect(getByText("頼んでいる…")).not.toBeNull()
    expect(getByText("0:42")).not.toBeNull()
    expect(getByText("「架空のセリフ」")).not.toBeNull()
    fireEvent.click(getByText("止める"))
    expect(interrupted).toBe(1)
  })

  it.each([
    ["succeeded", "済んだ"],
    ["failed", "できなかった"],
    ["interrupted", "止めた"],
  ] as const)("終わった札には終わり方（%s）とセリフが出て、止めるは出ない", (outcome, label) => {
    const { getByText, queryByText } = render(
      <UsageReviewCard
        review={withRun({ kind: "ended", outcome, speech: { kind: "said", text: "架空のセリフ" } })}
      />,
    )

    expect(getByText(label)).not.toBeNull()
    expect(getByText("「架空のセリフ」")).not.toBeNull()
    expect(queryByText("止める")).toBeNull()
  })
})
