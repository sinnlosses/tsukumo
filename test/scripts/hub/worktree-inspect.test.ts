// 作業ツリーを消す前の検査の、git の出力の読み方と、ダイアログに出す行・ボタンの語・赤い帯を見る。

import { describe, expect, test } from "vitest"

import {
  inspectionView,
  parsePorcelainEntries,
  parseSubmoduleStatus,
  type PorcelainEntry,
  type WorktreeGitInspection,
  type WorktreeRooms,
} from "../../../scripts/hub/worktree-inspect.ts"
import type { CheckRow } from "../../../src/browser/components/page/hub/domain/hub-operation.ts"

const CLEAN = {
  defaultBranch: "main",
  uncommitted: { kind: "ok", entries: [] },
  commits: { kind: "ok", ahead: 0, unpushed: 0 },
  branch: { kind: "merged", name: "repo-3", base: "main", inHead: true },
  submodules: { kind: "ok", paths: [], unpushed: [] },
} satisfies WorktreeGitInspection

const NO_ROOMS = { spawned: [], external: [], failed: [] } satisfies WorktreeRooms

const WITH_ROOM = {
  spawned: [{ child: 4, name: "藤の間", port: 7330 }],
  external: [],
  failed: [],
} satisfies WorktreeRooms

const THREE_FILES = [
  { status: "??", path: "src/a.ts" },
  { status: " M", path: "docs/c.txt" },
  { status: "??", path: "src/b.ts" },
] as const

function view(
  overrides: Partial<WorktreeGitInspection>,
  rooms: WorktreeRooms = NO_ROOMS,
): ReturnType<typeof inspectionView> {
  return inspectionView({ ...CLEAN, ...overrides }, rooms)
}

function row(mark: CheckRow["mark"], label: string, detail: string): CheckRow {
  return { mark, label, detail }
}

describe("inspectionView の行", () => {
  const uncommitted = (entries: WorktreeGitInspection["uncommitted"]) => ({ uncommitted: entries })
  const commits = (
    reading: WorktreeGitInspection["commits"],
    branch: WorktreeGitInspection["branch"] = CLEAN.branch,
  ) => ({ commits: reading, branch })
  const detached = (orphans?: number): WorktreeGitInspection["branch"] => ({
    kind: "detached",
    orphans: orphans === undefined ? { kind: "unreadable" } : { kind: "ok", count: orphans },
  })

  const table = [
    [uncommitted({ kind: "ok", entries: [] }), 0, row("ok", "未コミットの変更", "なし")],
    [
      uncommitted({ kind: "ok", entries: THREE_FILES }),
      0,
      row("ng", "未コミットの変更", "3 ファイル（src 2・docs 1）→ 捨てる"),
    ],
    [
      uncommitted({
        kind: "ok",
        entries: ["a/1", "a/2", "a/3", "b/1", "b/2", "c/1", "README.md", "d/1"].map((path) => ({
          status: "??",
          path,
        })),
      }),
      0,
      row("ng", "未コミットの変更", "8 ファイル（a 3・b 2・c 1・ほか 2）→ 捨てる"),
    ],
    [
      uncommitted({ kind: "ok", entries: [{ status: " M", path: "README.md" }] }),
      0,
      row("ng", "未コミットの変更", "1 ファイル（直下 1）→ 捨てる"),
    ],
    [
      uncommitted({ kind: "unreadable" }),
      0,
      row("ng", "未コミットの変更", "読めなかった → 消さない"),
    ],
    [commits({ kind: "ok", ahead: 0, unpushed: 0 }), 1, row("ok", "main に無いコミット", "なし")],
    [
      commits({ kind: "ok", ahead: 2, unpushed: 0 }),
      1,
      row("warn", "main に無いコミット", "2 件・origin に push 済み → ブランチに残る"),
    ],
    [
      commits({ kind: "ok", ahead: 2, unpushed: 2 }),
      1,
      row("warn", "main に無いコミット", "2 件・push していない → ブランチに残る"),
    ],
    [
      commits({ kind: "ok", ahead: 3, unpushed: 1 }),
      1,
      row("warn", "main に無いコミット", "3 件・うち 1 件は push していない → ブランチに残る"),
    ],
    [
      commits({ kind: "ok", ahead: 2 }),
      1,
      row("warn", "main に無いコミット", "2 件・origin が無い → ブランチに残る"),
    ],
    [
      commits({ kind: "ok", ahead: 2 }, detached(0)),
      1,
      row("warn", "main に無いコミット", "2 件・ほかのブランチにある → 消えない"),
    ],
    [
      commits({ kind: "ok", ahead: 2 }, detached(1)),
      1,
      row("ng", "main に無いコミット", "2 件・うち 1 件はどのブランチにも無い → 消さない"),
    ],
    [commits({ kind: "unreadable" }), 1, row("none", "main に無いコミット", "読めなかった")],
    [
      commits({ kind: "unreadable" }, detached()),
      1,
      row("ng", "main に無いコミット", "読めなかった → 消さない"),
    ],
    [{}, 2, row("ok", "ブランチ repo-3", "main にマージ済み → 一緒に消す")],
    [
      { branch: { kind: "merged", name: "repo-5", base: "origin/main", inHead: false } },
      2,
      row(
        "none",
        "ブランチ repo-5",
        "origin/main にマージ済み・本体のチェックアウトに無い → 残す（git branch -d が断る）",
      ),
    ],
    [
      { branch: { kind: "unmerged", name: "repo-4" } },
      2,
      row("none", "ブランチ repo-4", "main にマージしていない → 残す"),
    ],
    [
      { branch: { kind: "unreadable", name: "repo-4" } },
      2,
      row("none", "ブランチ repo-4", "マージを確かめられない → 消さずに残す"),
    ],
    [
      { branch: { kind: "default", name: "main" } },
      2,
      row("none", "ブランチ main", "既定のブランチ → 残す"),
    ],
    [{ branch: detached(0) }, 2, row("none", "ブランチ", "無い（detached HEAD）")],
    [{}, 3, row("ok", "サブモジュール", "なし")],
    [
      { submodules: { kind: "ok", paths: ["vendor/a", "vendor/b"], unpushed: [] } },
      3,
      row("ok", "サブモジュール", "2 個・remote に無いコミットなし"),
    ],
    [
      {
        submodules: {
          kind: "ok",
          paths: ["vendor/a"],
          unpushed: [{ path: "vendor/a", count: 2 }],
        },
      },
      3,
      row("ng", "サブモジュール", "vendor/a に remote に無いコミット 2 件 → 消さない"),
    ],
    [
      { submodules: { kind: "unreadable" } },
      3,
      row("ng", "サブモジュール", "読めなかった → 消さない"),
    ],
  ] satisfies readonly [Partial<WorktreeGitInspection>, number, CheckRow][]

  test.each(table.map(([overrides, index, expected]) => ({ overrides, index, expected })))(
    "行 $index は $expected.mark「$expected.label: $expected.detail」",
    ({ overrides, index, expected }) => {
      expect(view(overrides).rows[index]).toEqual(expected)
    },
  )
})

describe("inspectionView のボタン・赤い帯・印", () => {
  const dirty = { uncommitted: { kind: "ok", entries: THREE_FILES } } as const

  test.each([
    ["部屋と未コミット", dirty, WITH_ROOM, "部屋を止め、変更を捨てて削除", true],
    ["部屋だけ", {}, WITH_ROOM, "部屋を止めて削除", false],
    ["未コミットだけ", dirty, NO_ROOMS, "変更を捨てて削除", true],
    ["どちらも無い", {}, NO_ROOMS, "削除", false],
  ] as const)("%sならボタンは「%s」", (_name, overrides, rooms, submit, discard) => {
    expect(view(overrides, rooms)).toMatchObject({ submit, discard, blocked: false })
  })

  test("未コミットがあれば戻せないことを帯に出し、部屋があればその部屋でコミットするよう言う", () => {
    expect(view(dirty, WITH_ROOM).alert).toBe(
      "未コミットの変更 3 ファイルは戻せない。残すなら先にその部屋でコミットする。",
    )
    expect(view(dirty).alert).toBe(
      "未コミットの変更 3 ファイルは戻せない。残すなら先にコミットする。",
    )
    expect(view({}).alert).toBeUndefined()
  })

  test("消さない理由があれば帯はその理由で、印が立つ（未コミット → コミット → サブモジュールの順の最初）", () => {
    const blocked = view({
      ...dirty,
      branch: { kind: "detached", orphans: { kind: "ok", count: 1 } },
      commits: { kind: "ok", ahead: 1 },
      submodules: { kind: "unreadable" },
    })

    expect(blocked).toMatchObject({ blocked: true })
    expect(blocked.alert).toContain("どのブランチにも無いコミットが 1 件")
  })

  test("止める部屋は名前と port、印は止める子の番号と未コミットの件数を持つ", () => {
    expect(view(dirty, WITH_ROOM)).toMatchObject({
      rooms: [{ name: "藤の間", port: 7330 }],
      seen: { uncommittedCount: 3, roomChildren: [4] },
    })
  })

  test("未コミットの指紋は、同じ項目なら並びによらず等しく、1項目増えると違う", () => {
    const digest = (entries: readonly PorcelainEntry[]): string =>
      view({ uncommitted: { kind: "ok", entries } }).seen.uncommittedDigest

    expect(digest(THREE_FILES)).toBe(digest(THREE_FILES.toReversed()))
    expect(digest(THREE_FILES)).not.toBe(
      digest([...THREE_FILES, { status: "??", path: "src/d.ts" }]),
    )
  })
})

describe("見本の場面", () => {
  test("d-remove: 未コミット3つ・push 済みの1件・マージを確かめられない枝", () => {
    const shown = view(
      {
        uncommitted: { kind: "ok", entries: THREE_FILES },
        commits: { kind: "ok", ahead: 1, unpushed: 0 },
        branch: { kind: "unreadable", name: "tsukumo-3" },
      },
      WITH_ROOM,
    )

    expect(shown.rows.map(({ label, detail }) => `${label}: ${detail}`)).toEqual([
      "未コミットの変更: 3 ファイル（src 2・docs 1）→ 捨てる",
      "main に無いコミット: 1 件・origin に push 済み → ブランチに残る",
      "ブランチ tsukumo-3: マージを確かめられない → 消さずに残す",
      "サブモジュール: なし",
    ])
    expect(shown.submit).toBe("部屋を止め、変更を捨てて削除")
  })

  test("d-remove-clean: どれもきれいでマージ済み", () => {
    const shown = view({
      branch: { kind: "merged", name: "tsukumo-6", base: "main", inHead: true },
    })

    expect(shown.rows.map(({ mark, label, detail }) => `${mark} ${label}: ${detail}`)).toEqual([
      "ok 未コミットの変更: なし",
      "ok main に無いコミット: なし",
      "ok ブランチ tsukumo-6: main にマージ済み → 一緒に消す",
      "ok サブモジュール: なし",
    ])
    expect(shown.submit).toBe("削除")
  })
})

describe("parsePorcelainEntries", () => {
  test("名前の変更の項は元のパスを読み飛ばし、未追跡とパスの空白を読む", () => {
    const output = [
      " M a.txt",
      "R  新しい名前.txt",
      "元の名前.txt",
      "?? src/x y.ts",
      "?? docs/z",
      "",
    ]

    expect(parsePorcelainEntries(output.join("\0"))).toEqual([
      { status: " M", path: "a.txt" },
      { status: "R ", path: "新しい名前.txt" },
      { status: "??", path: "src/x y.ts" },
      { status: "??", path: "docs/z" },
    ])
  })

  test("複製の項も元のパスを読み飛ばす", () => {
    expect(
      parsePorcelainEntries(["C  copy.txt", "orig.txt", " D gone.txt", ""].join("\0")),
    ).toEqual([
      { status: "C ", path: "copy.txt" },
      { status: " D", path: "gone.txt" },
    ])
  })

  test("空の出力は項目なし", () => {
    expect(parsePorcelainEntries("")).toEqual([])
  })
})

describe("parseSubmoduleStatus", () => {
  const SHA = "0123456789abcdef0123456789abcdef01234567"

  test.each([
    [` ${SHA} vendor/sub (heads/main)`, { path: "vendor/sub", initialized: true }],
    [`+${SHA} vendor/sub (heads/main)`, { path: "vendor/sub", initialized: true }],
    [`-${SHA} vendor/sub`, { path: "vendor/sub", initialized: false }],
    [`U${SHA} vendor/sub`, { path: "vendor/sub", initialized: true }],
    [` ${SHA} vendor/sub`, { path: "vendor/sub", initialized: true }],
  ])("%s を読む", (line, expected) => {
    expect(parseSubmoduleStatus(`${line}\n`)).toEqual([expected])
  })

  test("入れ子のサブモジュールも行ごとに読み、空の出力は無い", () => {
    expect(
      parseSubmoduleStatus(` ${SHA} vendor/sub (heads/main)\n-${SHA} vendor/sub/inner\n`),
    ).toEqual([
      { path: "vendor/sub", initialized: true },
      { path: "vendor/sub/inner", initialized: false },
    ])
    expect(parseSubmoduleStatus("")).toEqual([])
  })
})
