import { writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import {
  readPreviousUsageReview,
  writePreviousUsageReview,
} from "../../../../../src/server/usage/adapter/review/previous-usage-review.ts"
import type { UsageReviewFindings } from "../../../../../src/shared/usage/usage-review.ts"
import { useTempDir } from "../../../../fixture/temp-dir.ts"
import { FICTIONAL_PROPOSAL_DETAIL } from "../../../../fixture/usage-proposal.ts"

const dir = useTempDir("previous-usage-review")

function path(): string {
  return join(dir(), "usage-review.json")
}

const FINDINGS: UsageReviewFindings = {
  days: 7,
  headline: "架空の冒頭の一言。",
  proposals: [
    {
      ...FICTIONAL_PROPOSAL_DETAIL,
      kind: "session-length",
      target: "",
      impact: "medium",
      title: "架空の見出し",
      basis: "架空の根拠",
      action: "架空のやること",
      followUp: "delegate",
    },
  ],
  bursts: [{ name: "example-plugin", runs: 1, tokens: 5000, sharePctByPrice: 12.5 }],
  effects: [
    {
      kind: "memory-file",
      target: "/tmp/fictional/CLAUDE.md",
      days: 7,
      currentValue: 800,
      adoption: {
        value: 1200,
        metric: { label: "架空の指標", unit: "トークン" },
        adoptedAt: 500,
        via: "self",
      },
    },
  ],
}

/** 版 1 のファイルの本文（提案が7欄で、単発の大口と効果の欄が無い形）。 */
const VERSION_1_BODY = {
  v: 1,
  reviewedAt: 1_000,
  findings: {
    days: 7,
    headline: "架空の冒頭の一言。",
    proposals: [
      {
        kind: "session-length",
        target: "",
        impact: "medium",
        title: "架空の見出し",
        basis: "架空の根拠",
        action: "架空のやること",
        followUp: "delegate",
      },
    ],
  },
}

describe("readPreviousUsageReview", () => {
  it("ファイルが無いときは none", () => {
    expect(readPreviousUsageReview(path())).toEqual({ kind: "none" })
  })

  it("版が違うときは none", () => {
    writeFileSync(path(), JSON.stringify({ v: 999, reviewedAt: 1_000, findings: FINDINGS }))
    expect(readPreviousUsageReview(path())).toEqual({ kind: "none" })
  })

  it("版 1 のファイル（提案の欄が少ない古い形）は none", () => {
    writeFileSync(path(), JSON.stringify(VERSION_1_BODY))
    expect(readPreviousUsageReview(path())).toEqual({ kind: "none" })
  })

  it("形が違う（findings が無い）ときは none", () => {
    writeFileSync(path(), JSON.stringify({ v: 1, reviewedAt: 1_000 }))
    expect(readPreviousUsageReview(path())).toEqual({ kind: "none" })
  })
})

describe("writePreviousUsageReview", () => {
  it("直前の1回だけを持つ（新しい結果が古い結果を置き換える）", () => {
    writePreviousUsageReview(1_000, FINDINGS, path())
    const later: UsageReviewFindings = { ...FINDINGS, headline: "架空の新しい一言。" }
    writePreviousUsageReview(2_000, later, path())

    expect(readPreviousUsageReview(path())).toEqual({
      kind: "found",
      reviewedAt: 2_000,
      findings: later,
    })
  })
})
