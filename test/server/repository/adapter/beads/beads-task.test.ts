import { describe, expect, it } from "vitest"

import type { BeadsIssue } from "../../../../../src/server/repository/adapter/beads/beads-port.ts"
import {
  doneTasksOfBeadsIssues,
  knownTaskSummaryOfBeadsIssues,
} from "../../../../../src/server/repository/adapter/beads/beads-task.ts"
import type { TaskSummaryItem } from "../../../../../src/shared/repository/task-summary.ts"

function issue(overrides: Partial<BeadsIssue> & Pick<BeadsIssue, "id" | "status">): BeadsIssue {
  return {
    title: `架空の${overrides.id}`,
    blockedBy: [],
    labels: [],
    difficulty: undefined,
    loopable: undefined,
    importance: "normal",
    urgency: "normal",
    draft: false,
    createdAtEpochMilliseconds: 0,
    closedAtEpochMilliseconds: undefined,
    description: "",
    acceptanceCriteria: "",
    notes: "",
    externalRef: undefined,
    ...overrides,
  }
}

function itemsOf(issues: readonly BeadsIssue[]): readonly TaskSummaryItem[] {
  return knownTaskSummaryOfBeadsIssues(issues).items
}

describe("knownTaskSummaryOfBeadsIssues の一覧", () => {
  it("組み込みの状態を todo・doing・hold・done に読み替え、ほかの値は other の変種に生の語のまま入れる", () => {
    const items = itemsOf([
      issue({ id: "t-1", status: "open", createdAtEpochMilliseconds: 1 }),
      issue({ id: "t-2", status: "in_progress", createdAtEpochMilliseconds: 2 }),
      issue({ id: "t-3", status: "deferred", createdAtEpochMilliseconds: 3 }),
      issue({
        id: "t-4",
        status: "closed",
        createdAtEpochMilliseconds: 4,
        closedAtEpochMilliseconds: 10,
      }),
      issue({ id: "t-5", status: "pending", createdAtEpochMilliseconds: 5 }),
      issue({ id: "t-6", status: "blocked", createdAtEpochMilliseconds: 6 }),
    ])

    expect(items.map((item) => [item.id, item.status])).toEqual([
      ["t-1", { kind: "known", status: "todo" }],
      ["t-2", { kind: "known", status: "doing" }],
      ["t-3", { kind: "known", status: "hold" }],
      ["t-4", { kind: "known", status: "done" }],
      ["t-5", { kind: "other", raw: "pending" }],
      ["t-6", { kind: "other", raw: "blocked" }],
    ])
  })

  it("ID の番号の昇順に並べ、番号 99 を 100 より前に置く", () => {
    const items = itemsOf([
      issue({ id: "x-100", status: "open", createdAtEpochMilliseconds: 1 }),
      issue({ id: "x-99", status: "open", createdAtEpochMilliseconds: 2 }),
    ])

    expect(items.map((item) => item.id)).toEqual(["x-99", "x-100"])
  })

  it("番号の取れない ID は末尾に、作った時刻の順で置く", () => {
    const items = itemsOf([
      issue({ id: "gh-new-y", status: "open", createdAtEpochMilliseconds: 2 }),
      issue({ id: "gh-new-x", status: "open", createdAtEpochMilliseconds: 1 }),
      issue({ id: "x-5", status: "open", createdAtEpochMilliseconds: 3 }),
    ])

    expect(items.map((item) => item.id)).toEqual(["x-5", "gh-new-x", "gh-new-y"])
  })

  it("ドラフトの印は着手前（open・deferred）だけ draft にし、ほかは印があっても状態のまま", () => {
    const items = itemsOf([
      issue({ id: "t-1", status: "deferred", draft: true, createdAtEpochMilliseconds: 1 }),
      issue({ id: "t-2", status: "open", draft: true, createdAtEpochMilliseconds: 2 }),
      issue({ id: "t-3", status: "in_progress", draft: true, createdAtEpochMilliseconds: 3 }),
      issue({
        id: "t-4",
        status: "closed",
        draft: true,
        createdAtEpochMilliseconds: 4,
        closedAtEpochMilliseconds: 10,
      }),
      issue({ id: "t-5", status: "deferred", createdAtEpochMilliseconds: 5 }),
    ])

    expect(items.map((item) => [item.id, item.status])).toEqual([
      ["t-1", { kind: "known", status: "draft" }],
      ["t-2", { kind: "known", status: "draft" }],
      ["t-3", { kind: "known", status: "doing" }],
      ["t-4", { kind: "known", status: "done" }],
      ["t-5", { kind: "known", status: "hold" }],
    ])
  })

  it("受付から来た印はドラフトの項目にだけ載せる", () => {
    const items = itemsOf([
      issue({ id: "t-1", status: "open", draft: true, fromIntake: true }),
      issue({ id: "t-2", status: "open", fromIntake: true }),
      issue({ id: "t-3", status: "in_progress", draft: true, fromIntake: true }),
      issue({ id: "t-4", status: "open", draft: true }),
    ])

    expect(items.map((item) => [item.id, item.fromIntake])).toEqual([
      ["t-1", true],
      ["t-2", undefined],
      ["t-3", undefined],
      ["t-4", undefined],
    ])
  })

  it("番号つきの ID と依存は tw と同じ大文字の形にし、番号の無い ID・題・ラベルは字のまま写し、作業先も写す", () => {
    const [item] = itemsOf([
      issue({
        id: "gh-12",
        status: "in_progress",
        title: "架空の題",
        blockedBy: ["gh-3", "t-a1b2"],
        labels: ["任意のタグ"],
        difficulty: "sonnet",
        loopable: "Y",
        workRepo: "架空の作業先",
        createdAtEpochMilliseconds: 1_000,
      }),
    ])

    expect(item).toEqual({
      createdAtEpochMilliseconds: 1_000,
      workRepo: "架空の作業先",
      id: "GH-12",
      summary: "架空の題",
      status: { kind: "known", status: "doing" },
      dependencies: ["GH-3", "t-a1b2"],
      waitingFor: [],
      labels: ["任意のタグ"],
      difficulty: "sonnet",
      loopable: "Y",
      importance: "normal",
      urgency: "normal",
      body: "",
      location: { kind: "none" },
    })
  })

  it("属性が無い課題でも labels は字のまま出し、label から属性を作らない", () => {
    const [item] = itemsOf([
      issue({ id: "gh-13", status: "open", labels: ["difficulty:opus", "loopable:N"] }),
    ])

    expect(item).toMatchObject({
      labels: ["difficulty:opus", "loopable:N"],
      difficulty: undefined,
      loopable: undefined,
    })
  })

  it("番号の取れない ID だけなら、作った時刻の順に並べ、同じ時刻なら ID の順にする", () => {
    const items = itemsOf([
      issue({ id: "t-b", status: "open", createdAtEpochMilliseconds: 20 }),
      issue({ id: "t-c", status: "open", createdAtEpochMilliseconds: 10 }),
      issue({ id: "t-a", status: "open", createdAtEpochMilliseconds: 20 }),
    ])

    expect(items.map((item) => item.id)).toEqual(["t-c", "t-a", "t-b"])
  })

  it("閉じた課題は閉じた時刻の新しいものから10件だけ残す", () => {
    const closedIssues = Array.from({ length: 12 }, (_, index) =>
      issue({
        id: `t-${100 + index}`,
        status: "closed",
        createdAtEpochMilliseconds: index,
        closedAtEpochMilliseconds: index,
      }),
    )
    const items = itemsOf(closedIssues)

    expect(items.map((item) => item.id)).toEqual([
      "T-102",
      "T-103",
      "T-104",
      "T-105",
      "T-106",
      "T-107",
      "T-108",
      "T-109",
      "T-110",
      "T-111",
    ])
  })

  it("閉じた課題を10件を超えて落とした件数を結果に載せ、落としていなければ 0 を載せる", () => {
    const closedIssues = (count: number): BeadsIssue[] =>
      Array.from({ length: count }, (_, index) =>
        issue({
          id: `t-${100 + index}`,
          status: "closed",
          createdAtEpochMilliseconds: index,
          closedAtEpochMilliseconds: index,
        }),
      )

    expect(knownTaskSummaryOfBeadsIssues(closedIssues(12))).toMatchObject({
      kind: "known",
      omittedClosedCount: 2,
    })
    const whole = knownTaskSummaryOfBeadsIssues(closedIssues(10))
    expect(whole.items).toHaveLength(10)
    expect(whole.omittedClosedCount).toBe(0)
  })

  it("未完了の課題が依存で指す閉じた課題は直近10件の外でも出し、指されない古いものは出さず、落とした件数が合う", () => {
    const closedIssues = Array.from({ length: 12 }, (_, index) =>
      issue({
        id: `t-${100 + index}`,
        status: "closed",
        createdAtEpochMilliseconds: index,
        closedAtEpochMilliseconds: index,
      }),
    )
    const issues = [
      ...closedIssues,
      issue({ id: "t-200", status: "open", blockedBy: ["t-100"], createdAtEpochMilliseconds: 50 }),
    ]

    const known = knownTaskSummaryOfBeadsIssues(issues)

    expect(known.items.map((item) => item.id)).toEqual([
      "T-100",
      "T-102",
      "T-103",
      "T-104",
      "T-105",
      "T-106",
      "T-107",
      "T-108",
      "T-109",
      "T-110",
      "T-111",
      "T-200",
    ])
    expect(known.omittedClosedCount).toBe(1)
  })

  it("external_ref が https:// の URL のときだけ保存先にする", () => {
    const [withUrl, withoutUrl, notHttps] = itemsOf([
      issue({ id: "t-1", status: "open", externalRef: "https://example.com/issues/1" }),
      issue({ id: "t-2", status: "open" }),
      issue({ id: "t-3", status: "open", externalRef: "example.com/issues/1" }),
    ])

    expect(withUrl?.location).toEqual({ kind: "issue", url: "https://example.com/issues/1" })
    expect(withoutUrl?.location).toEqual({ kind: "none" })
    expect(notHttps?.location).toEqual({ kind: "none" })
  })

  it("waitingFor には閉じていない課題の依存だけを依存の順で残し、閉じた・課題に無い依存は止めない", () => {
    const items = itemsOf([
      issue({ id: "t-1", status: "closed", closedAtEpochMilliseconds: 1 }),
      issue({ id: "t-2", status: "open" }),
      issue({ id: "t-3", status: "deferred" }),
      issue({ id: "t-4", status: "open", blockedBy: ["t-3", "t-1", "t-900", "t-2"] }),
      issue({ id: "t-5", status: "closed", closedAtEpochMilliseconds: 2, blockedBy: ["t-2"] }),
    ])

    expect(items.map((item) => [item.id, item.waitingFor])).toEqual([
      ["t-1", []],
      ["t-2", []],
      ["t-3", []],
      ["t-4", ["t-3", "t-2"]],
      ["t-5", []],
    ])
  })

  it("waitingFor も tw と同じ大文字の形で載せ、t- は番号が3桁以上のときだけ大文字にする", () => {
    const items = itemsOf([
      issue({ id: "gh-7", status: "open" }),
      issue({ id: "t-12", status: "open" }),
      issue({ id: "t-123", status: "open", blockedBy: ["gh-7", "t-12"] }),
    ])

    expect(items.map((item) => [item.id, item.waitingFor])).toEqual([
      ["GH-7", []],
      ["t-12", []],
      ["T-123", ["GH-7", "t-12"]],
    ])
  })
})

describe("knownTaskSummaryOfBeadsIssues の一覧の本文", () => {
  function bodyOf(fields: Partial<BeadsIssue>): string | undefined {
    return itemsOf([issue({ id: "t-1", status: "open", ...fields })])[0]?.body
  }

  it("本文の欄がどれも空なら空文字列", () => {
    expect(bodyOf({})).toBe("")
  })

  it("description は見出しを付けずに置き、acceptance_criteria・notes を見出し付きでこの順に続ける", () => {
    expect(
      bodyOf({
        description: "\n## 架空の節\n\n架空の本文\n",
        acceptanceCriteria: "架空の条件\n",
        notes: "架空のメモ",
      }),
    ).toBe("## 架空の節\n\n架空の本文\n\n## 受け入れ条件\n\n架空の条件\n\n## メモ\n\n架空のメモ\n")
  })

  it("空の欄は見出しごと出さない", () => {
    expect(bodyOf({ notes: "架空のメモ" })).toBe("## メモ\n\n架空のメモ\n")
  })
})

describe("knownTaskSummaryOfBeadsIssues のエピック", () => {
  const epic = (id: string, status = "open"): BeadsIssue =>
    issue({
      id,
      status,
      isEpic: true,
      closedAtEpochMilliseconds: status === "closed" ? 100 : undefined,
    })

  it("エピックに属するタスクの要約だけがエピックの ID と題を持つ", () => {
    const items = itemsOf([
      epic("gh-1"),
      issue({ id: "gh-2", status: "open", parentIds: ["gh-1"] }),
      issue({ id: "gh-3", status: "open" }),
      issue({ id: "gh-4", status: "open", parentIds: ["gh-3"] }),
    ])

    expect(items.map((item) => [item.id, item.epic])).toEqual([
      ["GH-2", { id: "GH-1", title: "架空のgh-1" }],
      ["GH-3", undefined],
      ["GH-4", undefined],
    ])
  })

  it("エピックは行に混ぜず、子の件数と済んだ件数を別の並びに載せる（一覧から落とした閉じた子も数える）", () => {
    const closedChildren = Array.from({ length: 12 }, (_, index) =>
      issue({
        id: `gh-${100 + index}`,
        status: "closed",
        parentIds: ["gh-1"],
        closedAtEpochMilliseconds: index,
      }),
    )

    const known = knownTaskSummaryOfBeadsIssues([
      epic("gh-1"),
      epic("gh-2"),
      issue({ id: "gh-3", status: "open", parentIds: ["gh-1"] }),
      ...closedChildren,
    ])

    expect(known.items.map((item) => item.id)).not.toContain("GH-1")
    expect(known.items.map((item) => item.id)).not.toContain("GH-2")
    expect(known.epics).toEqual([
      { id: "GH-1", title: "架空のgh-1", childCount: 13, doneCount: 12 },
      { id: "GH-2", title: "架空のgh-2", childCount: 0, doneCount: 0 },
    ])
    expect(known.omittedClosedCount).toBe(2)
  })

  it("閉じたエピックは、一覧に出るタスクが属するときだけ並びに残す", () => {
    const known = knownTaskSummaryOfBeadsIssues([
      epic("gh-1", "closed"),
      epic("gh-2", "closed"),
      issue({
        id: "gh-3",
        status: "closed",
        parentIds: ["gh-1"],
        closedAtEpochMilliseconds: 1,
      }),
    ])

    expect(known.epics?.map((entry) => entry.id)).toEqual(["GH-1"])
    expect(known.items.map((item) => item.id)).toEqual(["GH-3"])
    expect(known.omittedClosedCount).toBe(0)
  })

  it("親子の辺は dependencies と waitingFor に混ざらない", () => {
    const [item] = itemsOf([
      epic("gh-1"),
      issue({ id: "gh-2", status: "open", parentIds: ["gh-1"] }),
    ])

    expect(item).toMatchObject({ dependencies: [], waitingFor: [] })
  })

  it("閉じたエピックは終えたタスクに数えない", () => {
    expect(doneTasksOfBeadsIssues([epic("gh-1", "closed")])).toEqual([])
  })
})

describe("doneTasksOfBeadsIssues", () => {
  it("閉じた課題を閉じた時刻の順に拾い、閉じた時刻の無いものと閉じていないものは入れない", () => {
    const done = doneTasksOfBeadsIssues([
      issue({
        id: "t-1",
        status: "closed",
        createdAtEpochMilliseconds: 5,
        closedAtEpochMilliseconds: 1000,
      }),
      issue({ id: "t-2", status: "closed", closedAtEpochMilliseconds: 999 }),
      issue({ id: "t-3", status: "closed" }),
      issue({ id: "t-4", status: "in_progress" }),
    ])

    expect(done).toEqual([
      {
        id: "t-2",
        summary: "架空のt-2",
        dropped: false,
        fromDraft: false,
        createdAtEpochMilliseconds: 0,
        closedAtEpochMilliseconds: 999,
      },
      {
        id: "t-1",
        summary: "架空のt-1",
        dropped: false,
        fromDraft: false,
        createdAtEpochMilliseconds: 5,
        closedAtEpochMilliseconds: 1000,
      },
    ])
  })

  it("close_reason が cancelled なら取り下げ、from_draft があれば振り返り由来（どちらも終えた数には数える）", () => {
    const done = doneTasksOfBeadsIssues([
      issue({
        id: "t-1",
        status: "closed",
        closedAtEpochMilliseconds: 1,
        closeReason: "cancelled",
      }),
      issue({ id: "t-2", status: "closed", closedAtEpochMilliseconds: 2, fromDraft: true }),
      issue({ id: "t-3", status: "closed", closedAtEpochMilliseconds: 3, closeReason: "done" }),
      issue({ id: "gh-2105", status: "closed", closedAtEpochMilliseconds: 4 }),
    ])

    expect(done.map((task) => [task.id, task.dropped, task.fromDraft])).toEqual([
      ["t-1", true, false],
      ["t-2", false, true],
      ["t-3", false, false],
      ["GH-2105", false, false],
    ])
  })
})
