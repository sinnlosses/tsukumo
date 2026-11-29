import { describe, expect, it, vi } from "vitest"

import type { UsageProposalAdoption } from "../../../../../src/server/usage/core/review/usage-proposal-adoption-record.ts"
import {
  createUsageReviewRunner,
  type UsageReviewRunnerPorts,
  type UsageReviewSource,
} from "../../../../../src/server/usage/core/review/usage-review-runner.ts"
import type { SessionEvent } from "../../../../../src/shared/session/session-event.ts"
import type { RunnableUsageProposal } from "../../../../../src/shared/usage/usage-proposal.ts"
import type { UsageProposalRunOutcome } from "../../../../../src/shared/usage/usage-review.ts"
import { FICTIONAL_PROPOSAL_DETAIL } from "../../../../fixture/usage-proposal.ts"

// フィクスチャはすべて手で書いた架空の値。

const MODEL = "sonnet"
const DAYS = 14
const NOW = 1_767_323_045_000

const PROPOSAL = {
  ...FICTIONAL_PROPOSAL_DETAIL,
  kind: "memory-file",
  target: "/tmp/fictional/CLAUDE.md",
  impact: "medium",
  title: "架空の見出し",
  basis: "架空の根拠",
  action: "架空のやること",
  followUp: "delegate",
  metricValue: 4200,
} as const satisfies RunnableUsageProposal

function untilAborted(signal: AbortSignal): Promise<void> {
  return new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("中断")), { once: true })
  })
}

function querySource(proposal: () => Promise<void>): UsageReviewSource {
  return { kind: "query", review: async () => {}, proposal }
}

const HANGING: UsageReviewSource = {
  kind: "query",
  review: async () => {},
  proposal: (_request, _onEvent, signal) => untilAborted(signal),
}

const REPLAY: UsageReviewSource = { kind: "replay", review: [], proposal: [] }

function ports(
  source: UsageReviewSource,
  writeUsageProposalAdoption: (adoption: UsageProposalAdoption) => void,
): UsageReviewRunnerPorts {
  return {
    source,
    readContext: () => ({ persona: "架空の人格", expressions: [], cwd: "/tmp/fictional", env: {} }),
    dismissedKeys: () => [],
    hasTaskOperation: async () => true,
    writePreviousUsageReview: () => {},
    writeUsageProposalAdoption,
    readUsageProposalAdoptions: () => [],
    removeUsageProposalAdoptions: () => {},
    now: () => NOW,
  }
}

/** 提案を1件走らせ、終わりのイベントの終わり方を返す。`interrupt` なら始めた直後に止める。 */
async function runToEnd(
  runnerPorts: UsageReviewRunnerPorts,
  proposal: RunnableUsageProposal = PROPOSAL,
  interrupt = false,
): Promise<UsageProposalRunOutcome | undefined> {
  const events: SessionEvent[] = []
  const runner = createUsageReviewRunner(runnerPorts)
  runner.runProposal(proposal, MODEL, DAYS, (event) => events.push(event))
  if (interrupt) {
    runner.interrupt()
  }
  await vi.waitFor(() => expect(events.at(-1)?.kind).toBe("usage-proposal-run-ended"))
  const last = events.at(-1)
  return last?.kind === "usage-proposal-run-ended" ? last.outcome : undefined
}

describe("createUsageReviewRunner（提案の実行と採用の控え）", () => {
  it.each(["delegate", "task"] as const)(
    "%s の実行が済んだら、採用の控えを1件書く",
    async (followUp) => {
      const write = vi.fn<(adoption: UsageProposalAdoption) => void>()

      const outcome = await runToEnd(
        ports(
          querySource(async () => {}),
          write,
        ),
        { ...PROPOSAL, followUp },
      )

      expect(outcome).toBe("succeeded")
      expect(write).toHaveBeenCalledExactlyOnceWith({
        kind: "memory-file",
        target: "/tmp/fictional/CLAUDE.md",
        metric: { label: "メモリファイルの大きさ", unit: "トークン" },
        value: 4200,
        days: DAYS,
        adoptedAt: NOW,
        via: followUp,
      })
    },
  )

  it("失敗した実行は控えに書かない", async () => {
    const write = vi.fn<(adoption: UsageProposalAdoption) => void>()

    const outcome = await runToEnd(
      ports(
        querySource(async () => {
          throw new Error("API の失敗")
        }),
        write,
      ),
    )

    expect(outcome).toBe("failed")
    expect(write).not.toHaveBeenCalled()
  })

  it("止めた実行は控えに書かない", async () => {
    const write = vi.fn<(adoption: UsageProposalAdoption) => void>()

    expect(await runToEnd(ports(HANGING, write), PROPOSAL, true)).toBe("interrupted")
    expect(write).not.toHaveBeenCalled()
  })

  it("疑似セッションの再生は済んでも控えに書かない", async () => {
    const write = vi.fn<(adoption: UsageProposalAdoption) => void>()

    expect(await runToEnd(ports(REPLAY, write))).toBe("succeeded")
    expect(write).not.toHaveBeenCalled()
  })

  it("検証指標の値が無い提案は、済んでも控えに書かない", async () => {
    const write = vi.fn<(adoption: UsageProposalAdoption) => void>()
    const { metricValue: _omitted, ...withoutMetric } = PROPOSAL

    await runToEnd(
      ports(
        querySource(async () => {}),
        write,
      ),
      withoutMetric,
    )

    expect(write).not.toHaveBeenCalled()
  })

  it("控えの口が投げても、済んだで終わる", async () => {
    const outcome = await runToEnd(
      ports(
        querySource(async () => {}),
        () => {
          throw new Error("書けない")
        },
      ),
    )

    expect(outcome).toBe("succeeded")
  })
})
