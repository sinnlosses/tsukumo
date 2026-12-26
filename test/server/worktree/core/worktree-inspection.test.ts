import { describe, expect, it } from "vitest"

import {
  parseInitializedSubmodules,
  parseUncommittedEntries,
  type WorktreeGitInspection,
  worktreeInspectionOf,
} from "../../../../src/server/worktree/core/worktree-inspection.ts"
import type { RoomStatus } from "../../../../src/shared/session/conversation-moment.ts"
import type { InspectedSession } from "../../../../src/shared/worktree/worktree-removal.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"

const CLEAN = {
  defaultBranch: "main",
  uncommitted: { kind: "read", entries: [], digest: "架空の空" },
  commits: { kind: "read", ahead: 0, unpushed: 0 },
  branch: { kind: "merged", name: "作業-2", base: "main", inHead: true },
  submodules: { kind: "read", initialized: 0, unpushed: [] },
} satisfies WorktreeGitInspection

const uncommittedAt = (paths: readonly string[]): Partial<WorktreeGitInspection> => ({
  uncommitted: {
    kind: "read",
    entries: paths.map((path) => ({ status: "??", path })),
    digest: "架空のダイジェスト",
  },
})

const detached = (orphans?: number): WorktreeGitInspection["branch"] => ({
  kind: "detached",
  orphans: orphans === undefined ? { kind: "unreadable" } : { kind: "read", count: orphans },
})

const sessionsOf = (statuses: readonly RoomStatus[]): readonly InspectedSession[] =>
  statuses.map((status, index) => ({ slot: checkedSessionSlot(index + 1), status }))

function inspected(
  overrides: Partial<WorktreeGitInspection> = {},
  sessions: readonly InspectedSession[] = [],
) {
  return worktreeInspectionOf({ ...CLEAN, ...overrides }, sessions)
}

/** `label` の行を「印 結果」にして返す。 */
function checkAt(label: string, overrides: Partial<WorktreeGitInspection>): string | undefined {
  const check = inspected(overrides).checks.find((candidate) => candidate.label === label)
  return check && `${check.mark} ${check.detail}`
}

describe("worktreeInspectionOf", () => {
  it.each([
    [[], "ok なし"],
    [["done", "none"], "warn 2 件 → 先に閉じる"],
    [
      ["working", "awaiting-answer", "working", "failed"],
      "warn 4 件（作業中 2・答え待ち 1） → 先に閉じる",
    ],
  ] satisfies readonly (readonly [readonly RoomStatus[], string])[])(
    "表の頭に、セッション %j の件数と、作業中・答え待ちの内訳を出す",
    (statuses, expected) => {
      const [check] = inspected({}, sessionsOf(statuses)).checks

      expect(`${check?.label}: ${check?.mark} ${check?.detail}`).toBe(`セッション: ${expected}`)
    },
  )

  it.each([
    [uncommittedAt([]), "ok なし"],
    [uncommittedAt(["src/a", "docs/b", "src/c"]), "ng 3 ファイル（src 2・docs 1）→ 捨てる"],
    [
      uncommittedAt(["a/1", "a/2", "a/3", "b/1", "b/2", "c/1", "README.md", "d/1"]),
      "ng 8 ファイル（a 3・b 2・c 1・ほか 2）→ 捨てる",
    ],
    [uncommittedAt(["README.md"]), "ng 1 ファイル（直下 1）→ 捨てる"],
    [{ uncommitted: { kind: "unreadable" } }, "ng 読めなかった → 消さない"],
  ] satisfies readonly (readonly [Partial<WorktreeGitInspection>, string])[])(
    "未コミットの変更 %j は「%s」",
    (overrides, expected) => {
      expect(checkAt("未コミットの変更", overrides)).toBe(expected)
    },
  )

  it.each([
    [{ commits: { kind: "read", ahead: 0, unpushed: 0 } }, "ok なし"],
    [
      { commits: { kind: "read", ahead: 2, unpushed: 0 } },
      "warn 2 件・origin に push 済み → ブランチに残る",
    ],
    [
      { commits: { kind: "read", ahead: 2, unpushed: 2 } },
      "warn 2 件・push していない → ブランチに残る",
    ],
    [
      { commits: { kind: "read", ahead: 3, unpushed: 1 } },
      "warn 3 件・うち 1 件は push していない → ブランチに残る",
    ],
    [{ commits: { kind: "read", ahead: 2 } }, "warn 2 件・origin が無い → ブランチに残る"],
    [
      { commits: { kind: "read", ahead: 2 }, branch: detached(0) },
      "warn 2 件・ほかのブランチにある → 消えない",
    ],
    [
      { commits: { kind: "read", ahead: 2 }, branch: detached(1) },
      "ng 2 件・うち 1 件はどのブランチにも無い → 消さない",
    ],
    [{ commits: { kind: "unreadable" } }, "none 読めなかった"],
    [{ commits: { kind: "unreadable" }, branch: detached() }, "ng 読めなかった → 消さない"],
  ] satisfies readonly (readonly [Partial<WorktreeGitInspection>, string])[])(
    "既定のブランチに無いコミット %j は「%s」",
    (overrides, expected) => {
      expect(checkAt("main に無いコミット", overrides)).toBe(expected)
    },
  )

  it.each([
    [{}, "ブランチ 作業-2", "ok main にマージ済み → 一緒に消す"],
    [
      { branch: { kind: "merged", name: "作業-2", base: "origin/main", inHead: false } },
      "ブランチ 作業-2",
      "none origin/main にマージ済み・本体のチェックアウトに無い → 残す（git branch -d が断る）",
    ],
    [
      { branch: { kind: "unmerged", name: "作業-2" } },
      "ブランチ 作業-2",
      "none main にマージしていない → 残す",
    ],
    [
      { branch: { kind: "unreadable", name: "作業-2" } },
      "ブランチ 作業-2",
      "none マージを確かめられない → 消さずに残す",
    ],
    [{ branch: { kind: "default", name: "main" } }, "ブランチ main", "none 既定のブランチ → 残す"],
    [{ branch: detached(0) }, "ブランチ", "none 無い（detached HEAD）"],
  ] satisfies readonly (readonly [Partial<WorktreeGitInspection>, string, string])[])(
    "ブランチ %j は「%s: %s」",
    (overrides, label, expected) => {
      expect(checkAt(label, overrides)).toBe(expected)
    },
  )

  it.each([
    [{}, "ok なし"],
    [
      { submodules: { kind: "read", initialized: 2, unpushed: [] } },
      "ok 2 個・remote に無いコミットなし",
    ],
    [
      { submodules: { kind: "read", initialized: 1, unpushed: [{ path: "vendor/a", count: 2 }] } },
      "ng vendor/a に remote に無いコミット 2 件 → 消さない",
    ],
    [{ submodules: { kind: "unreadable" } }, "ng 読めなかった → 消さない"],
  ] satisfies readonly (readonly [Partial<WorktreeGitInspection>, string])[])(
    "サブモジュール %j は「%s」",
    (overrides, expected) => {
      expect(checkAt("サブモジュール", overrides)).toBe(expected)
    },
  )

  it("閉じるセッションと捨てる変更の有無で、ボタンの語と戻せないことの注意を変える", () => {
    const dirty = uncommittedAt(["src/a", "src/b"])
    const sessions = sessionsOf(["done"])

    expect(inspected({}, []).submitLabel).toBe("削除")
    expect(inspected({}, sessions).submitLabel).toBe("セッションを閉じて削除")
    expect(inspected(dirty, [])).toMatchObject({
      submitLabel: "変更を捨てて削除",
      alert: "未コミットの変更 2 ファイルは戻せない。残すなら先にコミットする。",
    })
    expect(inspected(dirty, sessions)).toMatchObject({
      submitLabel: "セッションを閉じ、変更を捨てて削除",
      alert: "未コミットの変更 2 ファイルは戻せない。残すなら先にそのセッションでコミットする。",
      blocked: false,
      seen: { uncommittedDigest: "架空のダイジェスト", uncommittedCount: 2, sessions },
    })
  })

  it("消さない理由があれば、捨てる変更の注意より先に出して止める", () => {
    const { alert, blocked } = inspected({
      ...uncommittedAt(["src/a"]),
      submodules: { kind: "unreadable" },
    })

    expect({ alert, blocked }).toEqual({
      alert: "サブモジュールを読めなかったので消さない",
      blocked: true,
    })
  })
})

describe("parseUncommittedEntries", () => {
  it("名前の変更・複製の項は元のパスを読み飛ばし、そのあとの項を落とさない", () => {
    const output = ["R  新しい名前", "README.md", "?? 空白 の名前", " C 写し", "Cargo", " M a", ""]

    expect(parseUncommittedEntries(output.join("\0"))).toEqual([
      { status: "R ", path: "新しい名前" },
      { status: "??", path: "空白 の名前" },
      { status: " C", path: "写し" },
      { status: " M", path: "a" },
    ])
    expect(parseUncommittedEntries("")).toEqual([])
  })
})

describe("parseInitializedSubmodules", () => {
  it("初期化したものだけを、末尾の枝の名前を外して返す", () => {
    const sha = "0123456789abcdef0123456789abcdef01234567"
    const output = [
      ` ${sha} vendor/a (heads/main)`,
      `+${sha} vendor/空白 あり (v1.0)`,
      `U${sha} vendor/c`,
      `-${sha} vendor/未初期化`,
      "",
    ]

    expect(parseInitializedSubmodules(output.join("\n"))).toEqual([
      "vendor/a",
      "vendor/空白 あり",
      "vendor/c",
    ])
  })
})
