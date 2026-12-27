import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  beadsOutcomeOf,
  findBeadsIntakeIssue,
  readBeadsIntakeRequest,
} from "../../../../../src/server/repository/adapter/beads/beads.ts"

describe("findBeadsIntakeIssue", () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "tsukumo-bd-intake-"))
    await writeFile(join(dir, "bd"), `#!/bin/sh\ncat "${dir}/stdout"\n`)
    await chmod(join(dir, "bd"), 0o755)
    vi.stubEnv("PATH", `${dir}${delimiter}${process.env["PATH"] ?? ""}`)
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(dir, { recursive: true, force: true })
  })

  const stdout = JSON.stringify([
    { id: "gh-1", metadata: { intake_request: "架空の依頼" } },
    { id: "gh-2", metadata: { intake_request: "別の依頼", work_repo: "架空の別" } },
    { id: "gh-3" },
  ])

  it.each([
    { request: "架空の依頼", workRepo: undefined, found: true },
    { request: "架空の依頼", workRepo: "架空の別", found: false },
    { request: "別の依頼", workRepo: "架空の別", found: true },
    { request: "別の依頼", workRepo: undefined, found: false },
    { request: "無い依頼", workRepo: undefined, found: false },
  ])(
    "依頼の文と作業先の両方が一致する課題だけを当てる（$request・$workRepo）",
    async ({ request, workRepo, found }) => {
      await writeFile(join(dir, "stdout"), stdout)
      const query = {
        request,
        receivedAtEpochMilliseconds: 0,
        ...(workRepo === undefined ? {} : { workRepo }),
      }

      expect(await findBeadsIntakeIssue(dir, query)).toBe(found)
    },
  )

  it.each([
    {
      name: "文のある課題",
      output: JSON.stringify([{ id: "gh-1", metadata: { intake_request: "架空の依頼" } }]),
      expected: "架空の依頼",
    },
    { name: "文の無い課題", output: JSON.stringify([{ id: "gh-1" }]), expected: undefined },
    { name: "壊れた出力", output: "架空の壊れた出力", expected: undefined },
  ])("readBeadsIntakeRequest は、$name なら依頼の文か無いを返す", async ({ output, expected }) => {
    await writeFile(join(dir, "stdout"), output)

    expect(await readBeadsIntakeRequest(dir, "gh-1")).toBe(expected)
  })
})

function issueOf(extra: Record<string, unknown>): unknown {
  return {
    id: "gh-1",
    title: "架空の題",
    status: "open",
    created_at: "2026-01-01T00:00:00Z",
    ...extra,
  }
}

function attributesOf(extra: Record<string, unknown>) {
  const outcome = beadsOutcomeOf(JSON.stringify([issueOf(extra)]))
  if (outcome.kind !== "issues") {
    throw new Error("読めるはず")
  }
  const [issue] = outcome.issues
  if (issue === undefined) {
    throw new Error("課題が残るはず")
  }
  return { difficulty: issue.difficulty, loopable: issue.loopable, labels: issue.labels }
}

function priorityOf(extra: Record<string, unknown>) {
  const outcome = beadsOutcomeOf(JSON.stringify([issueOf(extra)]))
  const issue = outcome.kind === "issues" ? outcome.issues[0] : undefined
  if (issue === undefined) {
    throw new Error("課題が残るはず")
  }
  return { importance: issue.importance, urgency: issue.urgency }
}

function draftOf(extra: Record<string, unknown>): boolean | undefined {
  const outcome = beadsOutcomeOf(JSON.stringify([issueOf(extra)]))
  return outcome.kind === "issues" ? outcome.issues[0]?.draft : undefined
}

function closeReasonOf(extra: Record<string, unknown>): string | undefined {
  const outcome = beadsOutcomeOf(JSON.stringify([issueOf(extra)]))
  return outcome.kind === "issues" ? outcome.issues[0]?.closeReason : undefined
}

function fromDraftOf(extra: Record<string, unknown>): boolean | undefined {
  const outcome = beadsOutcomeOf(JSON.stringify([issueOf(extra)]))
  return outcome.kind === "issues" ? outcome.issues[0]?.fromDraft : undefined
}

function workRepoOf(extra: Record<string, unknown>): string | undefined {
  const outcome = beadsOutcomeOf(JSON.stringify([issueOf(extra)]))
  return outcome.kind === "issues" ? outcome.issues[0]?.workRepo : undefined
}

describe("beadsOutcomeOf の親子とエピック", () => {
  it("parent-child の依存は親として読み、blockedBy に混ぜない", () => {
    const outcome = beadsOutcomeOf(
      JSON.stringify([
        issueOf({
          dependencies: [
            { depends_on_id: "gh-9", type: "parent-child" },
            { depends_on_id: "gh-2", type: "blocks" },
          ],
        }),
      ]),
    )

    expect(outcome).toMatchObject({ issues: [{ parentIds: ["gh-9"], blockedBy: ["gh-2"] }] })
  })

  it("issue_type が epic の課題だけエピックにする", () => {
    const outcome = beadsOutcomeOf(
      JSON.stringify([
        issueOf({ id: "gh-1", issue_type: "epic" }),
        issueOf({ id: "gh-2", issue_type: "task" }),
        issueOf({ id: "gh-3" }),
      ]),
    )

    expect(outcome).toMatchObject({
      issues: [{ isEpic: true }, { isEpic: false }, { isEpic: false }],
    })
  })
})

describe("beadsOutcomeOf の metadata", () => {
  it("work_repo は空でない文字列のときだけ workRepo に載る", () => {
    expect(workRepoOf({ metadata: { work_repo: "架空の作業先" } })).toBe("架空の作業先")
    expect(workRepoOf({ metadata: {} })).toBeUndefined()
    expect(workRepoOf({ metadata: { work_repo: 3 } })).toBeUndefined()
    expect(workRepoOf({ metadata: { work_repo: "" } })).toBeUndefined()
  })

  it("draft が Y なら draft、無いか Y 以外なら draft でない", () => {
    expect(draftOf({ metadata: { draft: "Y" } })).toBe(true)
    expect(draftOf({ metadata: {} })).toBe(false)
    expect(draftOf({ metadata: { draft: "N" } })).toBe(false)
  })

  it("close_reason は文字列を closeReason に、無い・空は載せない", () => {
    expect(closeReasonOf({ close_reason: "cancelled" })).toBe("cancelled")
    expect(closeReasonOf({})).toBeUndefined()
    expect(closeReasonOf({ close_reason: "" })).toBeUndefined()
  })

  it("from_draft は空でない文字列のときだけ fromDraft（中身は読まない）", () => {
    expect(fromDraftOf({ metadata: { from_draft: "架空の印" } })).toBe(true)
    expect(fromDraftOf({ metadata: {} })).toBe(false)
    expect(fromDraftOf({ metadata: { from_draft: "" } })).toBe(false)
    expect(fromDraftOf({ metadata: { from_draft: 1 } })).toBe(false)
  })

  it("intake_request は空でない文字列のときだけ fromIntake にし、依頼の文は読んだ課題に残さない", () => {
    const issueFrom = (request: unknown) => {
      const outcome = beadsOutcomeOf(
        JSON.stringify([issueOf({ metadata: { intake_request: request } })]),
      )
      return outcome.kind === "issues" ? outcome.issues[0] : undefined
    }

    expect(issueFrom("架空の依頼")?.fromIntake).toBe(true)
    expect(JSON.stringify(issueFrom("架空の依頼"))).not.toContain("架空の依頼")
    expect(issueFrom("")?.fromIntake).toBe(false)
    expect(issueFrom(1)?.fromIntake).toBe(false)
  })

  it("difficulty と loopable を読む", () => {
    expect(attributesOf({ metadata: { difficulty: "sonnet", loopable: "Y" } })).toMatchObject({
      difficulty: "sonnet",
      loopable: "Y",
    })
  })

  it("importance と urgency を読む", () => {
    expect(priorityOf({ metadata: { importance: "high", urgency: "low" } })).toEqual({
      importance: "high",
      urgency: "low",
    })
  })

  it.each([
    ["欄なし", {}],
    ["metadata が null", { metadata: null }],
    ["キーなし", { metadata: {} }],
    ["語彙の外", { metadata: { importance: "urgent", urgency: "HIGH" } }],
    ["文字列でない値", { metadata: { importance: 3, urgency: null } }],
  ])("importance と urgency は%sなら normal", (_name, extra) => {
    expect(priorityOf(extra)).toEqual({ importance: "normal", urgency: "normal" })
  })

  it("ほかのキーは無視する", () => {
    expect(
      attributesOf({ metadata: { difficulty: "opus", loopable: "N", task_plan_base: "x" } }),
    ).toMatchObject({ difficulty: "opus", loopable: "N" })
  })

  it("表に無い値は undefined にし、課題は残す", () => {
    expect(attributesOf({ metadata: { difficulty: "gpt", loopable: "y" } })).toMatchObject({
      difficulty: undefined,
      loopable: undefined,
    })
  })

  it("文字列でない値は undefined", () => {
    expect(attributesOf({ metadata: { difficulty: 3 } }).difficulty).toBeUndefined()
  })

  it.each([
    ["null", { metadata: null }],
    ["欄なし", {}],
    ["配列", { metadata: ["sonnet"] }],
  ])("metadata が%sでも課題は残り、属性は undefined", (_name, extra) => {
    expect(attributesOf(extra)).toMatchObject({ difficulty: undefined, loopable: undefined })
  })

  it("label からは読まず、labels は字のまま", () => {
    expect(attributesOf({ labels: ["difficulty:opus"] })).toEqual({
      difficulty: undefined,
      loopable: undefined,
      labels: ["difficulty:opus"],
    })
  })
})
