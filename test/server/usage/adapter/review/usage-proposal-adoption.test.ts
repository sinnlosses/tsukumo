import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import {
  readUsageProposalAdoptions,
  removeUsageProposalAdoptions,
  writeUsageProposalAdoption,
} from "../../../../../src/server/usage/adapter/review/usage-proposal-adoption.ts"
import type { UsageProposalAdoption } from "../../../../../src/server/usage/core/review/usage-proposal-adoption-record.ts"
import { usageProposalKey } from "../../../../../src/shared/usage/usage-proposal.ts"
import { useTempDir } from "../../../../fixture/temp-dir.ts"

const dir = useTempDir("usage-proposal-adoption")

function path(): string {
  return join(dir(), "usage-proposal-adoptions.json")
}

const ADOPTION = {
  kind: "session-length",
  target: "",
  metric: { label: "20万を超えたステップの超過分の割合", unit: "%" },
  value: 12,
  days: 7,
  adoptedAt: 1_767_323_045_000,
  via: "self",
} as const satisfies UsageProposalAdoption

describe("readUsageProposalAdoptions", () => {
  it("ファイルが無いときは空", () => {
    expect(readUsageProposalAdoptions(path())).toEqual([])
  })

  it("壊れた JSON は空", () => {
    writeFileSync(path(), "{not json")
    expect(readUsageProposalAdoptions(path())).toEqual([])
  })

  it("版が違うときは空", () => {
    writeFileSync(path(), JSON.stringify({ v: 999, adoptions: [ADOPTION] }))
    expect(readUsageProposalAdoptions(path())).toEqual([])
  })

  it("形が違うときは空", () => {
    writeFileSync(path(), JSON.stringify({ v: 1, adoptions: [{ kind: "session-length" }] }))
    expect(readUsageProposalAdoptions(path())).toEqual([])
  })
})

describe("writeUsageProposalAdoption", () => {
  it("足した控えが読める", () => {
    writeUsageProposalAdoption(ADOPTION, path())

    expect(readUsageProposalAdoptions(path())).toEqual([ADOPTION])
  })

  it("同じ識別子を重ねると後のほうで置き換わり、1件のまま", () => {
    const later = {
      ...ADOPTION,
      value: 30,
      adoptedAt: 1_767_916_800_000,
      via: "task",
    } as const satisfies UsageProposalAdoption
    writeUsageProposalAdoption(ADOPTION, path())
    writeUsageProposalAdoption(later, path())

    expect(readUsageProposalAdoptions(path())).toEqual([later])
  })

  it("別の識別子は並ぶ", () => {
    const other = {
      ...ADOPTION,
      kind: "model-choice",
      target: "sonnet",
      metric: { label: "移す先のモデルのトークンの割合", unit: "%" },
    } as const satisfies UsageProposalAdoption
    writeUsageProposalAdoption(ADOPTION, path())
    writeUsageProposalAdoption(other, path())

    expect(readUsageProposalAdoptions(path())).toEqual([ADOPTION, other])
  })

  it("書き込み先が書けなくても投げない", () => {
    const blocked = join(dir(), "blocked")
    mkdirSync(blocked)

    expect(() => {
      writeUsageProposalAdoption(ADOPTION, blocked)
    }).not.toThrow()
  })
})

describe("removeUsageProposalAdoptions", () => {
  const OTHER = {
    ...ADOPTION,
    kind: "model-choice",
    target: "sonnet",
  } as const satisfies UsageProposalAdoption

  it("識別子に当たる控えだけを外し、ほかは残る", () => {
    writeUsageProposalAdoption(ADOPTION, path())
    writeUsageProposalAdoption(OTHER, path())

    removeUsageProposalAdoptions([usageProposalKey(ADOPTION)], path())

    expect(readUsageProposalAdoptions(path())).toEqual([OTHER])
  })

  it("当たる控えが無ければそのまま", () => {
    writeUsageProposalAdoption(ADOPTION, path())

    removeUsageProposalAdoptions(["unused-mcp:none"], path())

    expect(readUsageProposalAdoptions(path())).toEqual([ADOPTION])
  })

  it("書き込み先が書けなくても投げない", () => {
    const blocked = join(dir(), "blocked-remove")
    mkdirSync(blocked)

    expect(() => {
      removeUsageProposalAdoptions([usageProposalKey(ADOPTION)], blocked)
    }).not.toThrow()
  })
})
