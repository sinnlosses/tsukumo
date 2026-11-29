import { existsSync } from "node:fs"
import { join } from "node:path"

import { afterEach, describe, expect, it, vi } from "vitest"

import { readUsageProposalAdoptions } from "../../src/server/usage/adapter/review/usage-proposal-adoption.ts"
import { FRAME_ERROR_REASON } from "../../src/shared/frame-error-reason.ts"
import type { SessionEvent } from "../../src/shared/session/session-event.ts"
import { type UsageProposal, usageProposalKey } from "../../src/shared/usage/usage-proposal.ts"
import { wireUsageReview } from "../../src/wiring/usage.ts"
import type { WiringDriver } from "../../src/wiring/wiring-context.ts"
import { bundledFakeSession } from "../fixture/bundled-fake-session.ts"
import { NOOP_CHAT_ARCHIVE } from "../fixture/chat.ts"
import { startRouter } from "../fixture/command-router.ts"
import { useTempDir } from "../fixture/temp-dir.ts"
import { EMPTY_FINDINGS_EXTRAS, FICTIONAL_PROPOSAL_DETAIL } from "../fixture/usage-proposal.ts"

// フィクスチャはすべて手で書いた架空の値。

const home = useTempDir("usage-proposal-adopt")

const NOW = 1_767_323_045_000
const DAYS = 7

const SELF_PROPOSAL = {
  ...FICTIONAL_PROPOSAL_DETAIL,
  kind: "speak-only-step",
  target: "",
  category: "habit",
  change: "",
  impact: "small",
  title: "架空の見出し",
  basis: "架空の根拠",
  action: "架空のやること",
  followUp: "self",
  metricValue: 9,
} as const satisfies UsageProposal

const DELEGATE_PROPOSAL = {
  ...SELF_PROPOSAL,
  kind: "tool-result",
  target: "ExampleTool",
  category: "setting",
  followUp: "delegate",
} as const satisfies UsageProposal

const FAKE_DRIVER = {
  kind: "fake",
  session: bundledFakeSession(),
  scene: undefined,
  sceneUntil: undefined,
} satisfies WiringDriver

afterEach(() => {
  vi.unstubAllEnvs()
})

function adopt(driver: WiringDriver, proposal: UsageProposal): SessionEvent {
  vi.stubEnv("TSUKUMO_HOME", home())
  const wired = wireUsageReview(
    {
      cwd: "/fictional",
      now: () => NOW,
      inheritedEnv: {},
      driver,
      chatArchive: NOOP_CHAT_ARCHIVE,
      throwawayQuery: () => undefined,
    },
    false,
  )
  return wired.commands.adoptUsageProposal({ proposal, days: DAYS })
}

function adoptionsPath(): string {
  return join(home(), "usage-proposal-adoptions.json")
}

describe("wireUsageReview の「自分でやった」", () => {
  it("採用の控えを書き、recorded: true のイベントを返す", () => {
    expect(adopt({ kind: "sdk" }, SELF_PROPOSAL)).toEqual({
      kind: "usage-proposal-adopted",
      key: usageProposalKey(SELF_PROPOSAL),
      recorded: true,
    })
    expect(readUsageProposalAdoptions(adoptionsPath())).toEqual([
      {
        kind: "speak-only-step",
        target: "",
        metric: { label: "speak だけのステップの数", unit: "回" },
        value: 9,
        days: DAYS,
        adoptedAt: NOW,
        via: "self",
      },
    ])
  })

  it("検証指標の値が無い提案は書かず、recorded: false", () => {
    const { metricValue: _omitted, ...withoutMetric } = SELF_PROPOSAL

    expect(adopt({ kind: "sdk" }, withoutMetric)).toMatchObject({ recorded: false })
    expect(existsSync(adoptionsPath())).toBe(false)
  })

  it("疑似セッションでは書かず、recorded: false", () => {
    expect(adopt(FAKE_DRIVER, SELF_PROPOSAL)).toMatchObject({ recorded: false })
    expect(existsSync(adoptionsPath())).toBe(false)
  })
})

describe("createSocketRouter（usageReview.adoptProposal）", () => {
  const resultEvent = {
    kind: "usage-review-result",
    findings: {
      days: DAYS,
      headline: "架空の一言。",
      proposals: [SELF_PROPOSAL, DELEGATE_PROPOSAL],
      ...EMPTY_FINDINGS_EXTRAS,
    },
  } as const satisfies SessionEvent

  it("ボタンが self の提案は受け、返したイベントをいまの代へ流す", async () => {
    const { commands, observe, emitted } = startRouter()
    observe(resultEvent)

    expect(
      await commands.usageReview.adoptProposal({
        kind: SELF_PROPOSAL.kind,
        target: SELF_PROPOSAL.target,
      }),
    ).toEqual({ ok: true })
    expect(emitted).toContainEqual({
      kind: "usage-proposal-adopted",
      key: usageProposalKey(SELF_PROPOSAL),
      recorded: true,
    })
  })

  it("見つからない識別子と、ボタンが self でない提案は断る", async () => {
    const { commands, observe } = startRouter()
    observe(resultEvent)
    const refused = { ok: false, reason: FRAME_ERROR_REASON.usageProposalAdoptFailed }

    expect(
      await commands.usageReview.adoptProposal({ kind: "tool-result", target: "UnknownTool" }),
    ).toEqual(refused)
    expect(
      await commands.usageReview.adoptProposal({
        kind: DELEGATE_PROPOSAL.kind,
        target: DELEGATE_PROPOSAL.target,
      }),
    ).toEqual(refused)
  })
})
