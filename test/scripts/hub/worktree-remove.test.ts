// 作業ツリーを消せるかの判定と止める部屋の分け方、検査し直したときに消すかの判定、消したあとの知らせを見る。

import { describe, expect, test } from "vitest"

import type { RoomRepository } from "../../../scripts/hub/room-grid.ts"
import type { PlacedWorktree, RepositoryWorktrees } from "../../../scripts/hub/room-group.ts"
import type { RoomSlot, RowOnlySlot } from "../../../scripts/hub/room-slot.ts"
import {
  inspectionView,
  type WorktreeGitInspection,
  type WorktreeRooms,
} from "../../../scripts/hub/worktree-inspect.ts"
import {
  parseRemoveWorktreeBody,
  removalDecision,
  removableWorktreePaths,
  removalNotice,
  worktreeRemovability,
} from "../../../scripts/hub/worktree-remove.ts"

const REPOSITORY = { name: "架空のリポジトリ", path: "~/架空/repo" } satisfies RoomRepository

function runningRoom(port: number, cwd: string, child?: number): RoomSlot {
  return {
    kind: "running",
    room: {
      port,
      name: `架空の間 ${String(port)}`,
      url: `http://127.0.0.1:${String(port)}/`,
      cwd,
      repository: REPOSITORY,
    },
    owner:
      child === undefined
        ? { kind: "external" }
        : {
            kind: "spawned",
            child: { index: child, pid: 100 + child, cwd, logPath: `/架空/log/${String(child)}` },
          },
  }
}

function rowOnly(kind: RowOnlySlot["kind"], index: number, cwd: string): RowOnlySlot {
  const place = {
    index,
    cwd,
    logPath: `/架空/log/${String(index)}`,
    worktree: cwd.split("/").at(-1) ?? "",
    repository: REPOSITORY,
  }
  return kind === "starting"
    ? { ...place, kind, step: "room" }
    : { ...place, kind, reason: "setup", message: "依存を入れられなかった" }
}

function worktree(path: string, extra: Partial<PlacedWorktree> = {}): PlacedWorktree {
  return { path, branch: path.split("/").at(-1) ?? "", cwds: [path], ...extra }
}

const SLOTS = [
  runningRoom(7330, "/架空/repo-2", 1),
  rowOnly("starting", 2, "/架空/repo-2/sub"),
  rowOnly("failed", 3, "/架空/repo-2"),
  runningRoom(7331, "/架空/repo-5"),
  runningRoom(7332, "/架空/他", 4),
] satisfies readonly RoomSlot[]

const REPOSITORIES = [
  {
    repository: REPOSITORY,
    worktrees: [
      worktree("/架空/repo", { branch: "main" }),
      worktree("/架空/repo-2", { cwds: ["/架空/repo-2", "/架空/repo-2/sub"] }),
      worktree("/架空/repo-3", { cwds: [] }),
      worktree("/架空/repo-4", { lane: { task: "架空甲", state: "ACTIVE" } }),
      worktree("/架空/repo-5"),
      worktree("/架空/repo-6", { cwds: [] }),
    ],
  },
] satisfies readonly RepositoryWorktrees[]

const CONTEXT = { repositories: REPOSITORIES, slots: SLOTS, hubCheckout: "/架空/repo-6/bin" }

describe("worktreeRemovability", () => {
  test.each([
    ["一覧に無いパス", "/架空/無い", CONTEXT, 400, "並べている作業ツリーでない: /架空/無い"],
    [
      "レーンが読めないリポジトリ",
      "/架空/repo-3",
      {
        ...CONTEXT,
        repositories: REPOSITORIES.map((entry) => ({ ...entry, lanesUnreadable: true as const })),
      },
      409,
      "tw のレーンを読めず、レーンの作業ツリーか確かめられないので消さない",
    ],
    [
      "本体のチェックアウト",
      "/架空/repo",
      CONTEXT,
      409,
      "リポジトリの本体のチェックアウトは消さない",
    ],
    [
      "レーンの作業ツリー",
      "/架空/repo-4",
      CONTEXT,
      409,
      "レーンの作業ツリー（架空甲）は tw が管理するので消さない",
    ],
    [
      "ハブを起こしたチェックアウト",
      "/架空/repo-6",
      CONTEXT,
      409,
      "ハブを起こしたチェックアウトは消さない（消すとハブが部屋を起こせなくなる）",
    ],
    [
      "外の部屋が動いている作業ツリー",
      "/架空/repo-5",
      CONTEXT,
      409,
      "外の部屋（架空の間 7331）が動いているので消さない",
    ],
  ])("%sは消さない", (_name, path, context, status, reason) => {
    expect(worktreeRemovability(path, context)).toEqual({ kind: "fixed", status, reason })
  })

  test("ハブが起こした部屋のある作業ツリーは消せて、動いている子と起動中の行を止める相手に、失敗の行を消す行に分け、別の作業ツリーの部屋は入れない", () => {
    expect(worktreeRemovability("/架空/repo-2", CONTEXT)).toMatchObject({
      kind: "removable",
      repositoryCwd: "/架空/repo",
      worktree: { path: "/架空/repo-2", branch: "repo-2" },
      rooms: {
        spawned: [
          { child: 1, name: "架空の間 7330", port: 7330 },
          { child: 2, name: "sub" },
        ],
        external: [],
        failed: [3],
      },
    })
  })

  test("部屋の無い作業ツリーは止める部屋なしで消せる", () => {
    expect(worktreeRemovability("/架空/repo-3", CONTEXT)).toMatchObject({
      kind: "removable",
      repositoryCwd: "/架空/repo",
      rooms: { spawned: [], external: [], failed: [] },
    })
  })
})

describe("removableWorktreePaths", () => {
  test("消せる作業ツリーのパスだけを、一覧の順に返す", () => {
    expect(removableWorktreePaths(CONTEXT)).toEqual(["/架空/repo-2", "/架空/repo-3"])
  })
})

const GIT_CLEAN = {
  defaultBranch: "main",
  uncommitted: { kind: "ok", entries: [] },
  commits: { kind: "ok", ahead: 0, unpushed: 0 },
  branch: { kind: "merged", name: "repo-3", base: "main", inHead: true },
  submodules: { kind: "ok", paths: [], unpushed: [] },
} satisfies WorktreeGitInspection

const FILES = ["src/a.ts", "src/b.ts", "docs/c.txt"].map((path) => ({ status: "??", path }))

const GIT_DIRTY = { ...GIT_CLEAN, uncommitted: { kind: "ok", entries: FILES } } as const

const NONE = { spawned: [], external: [], failed: [] } satisfies WorktreeRooms

const ROOM = {
  ...NONE,
  spawned: [{ child: 4, name: "藤の間", port: 7330 }],
} satisfies WorktreeRooms

type RemoveRequest = Extract<ReturnType<typeof parseRemoveWorktreeBody>, { kind: "ok" }>["request"]

/** ダイアログに `shown` を出し、ページがそのまま送り返した要求。`discard` を渡すとページの代わりに決める。 */
function requestFor(
  shown: WorktreeGitInspection,
  rooms: WorktreeRooms,
  discard?: boolean,
): RemoveRequest {
  const { seen, discard: shownDiscard } = inspectionView(shown, rooms)
  const parsed = parseRemoveWorktreeBody(
    JSON.stringify({ path: "/架空/repo-3", discard: discard ?? shownDiscard, seen }),
  )
  if (parsed.kind === "invalid") {
    throw new Error(parsed.reason)
  }
  return parsed.request
}

describe("parseRemoveWorktreeBody", () => {
  test.each([
    ["大きすぎる本文", undefined, "本文が大きすぎる"],
    ["形の違う本文", JSON.stringify({ path: "/架空/repo-3", discard: "yes" }), "本文の形が違う"],
  ])("%sは断る", (_name, body, reason) => {
    expect(parseRemoveWorktreeBody(body)).toEqual({ kind: "invalid", reason })
  })
})

describe("removalDecision", () => {
  test.each([
    [
      "捨てる指示の無い未コミット",
      GIT_DIRTY,
      NONE,
      requestFor(GIT_DIRTY, NONE, false),
      "未コミットの変更がある（3 ファイル）のに、捨てる指示が無い。開き直して確かめる",
    ],
    [
      "開いたあとに増えた未コミット",
      GIT_DIRTY,
      NONE,
      requestFor(GIT_CLEAN, NONE),
      "ダイアログを開いたあとに未コミットの変更が変わった（0 → 3 ファイル）。開き直して確かめる",
    ],
    [
      "捨てると決めたあとに増えた未コミット",
      { ...GIT_CLEAN, uncommitted: { kind: "ok", entries: FILES.slice(0, 2) } },
      NONE,
      requestFor({ ...GIT_CLEAN, uncommitted: { kind: "ok", entries: FILES.slice(0, 1) } }, NONE),
      "ダイアログを開いたあとに未コミットの変更が変わった（1 → 2 ファイル）。開き直して確かめる",
    ],
    [
      "開いたあとに起きた部屋",
      GIT_CLEAN,
      ROOM,
      requestFor(GIT_CLEAN, NONE),
      "ダイアログを開いたあとに部屋が起きた（藤の間）。開き直して確かめる",
    ],
    [
      "開いたあとに起きた外の部屋",
      GIT_CLEAN,
      { ...NONE, external: [{ name: "架空の間", port: 7331 }] },
      requestFor(GIT_CLEAN, NONE),
      "外の部屋（架空の間）が動いているので消さない",
    ],
    [
      "サブモジュールの remote に無いコミット",
      {
        ...GIT_CLEAN,
        submodules: {
          kind: "ok",
          paths: ["vendor/sub"],
          unpushed: [{ path: "vendor/sub", count: 1 }],
        },
      },
      NONE,
      requestFor(GIT_CLEAN, NONE),
      "サブモジュールに remote に無いコミットがあるので消さない（vendor/sub 1 件）",
    ],
    [
      "読めないサブモジュール",
      { ...GIT_CLEAN, submodules: { kind: "unreadable" } },
      NONE,
      requestFor(GIT_CLEAN, NONE),
      "サブモジュールを読めなかったので消さない",
    ],
    [
      "detached HEAD のどのブランチにも無いコミット",
      {
        ...GIT_CLEAN,
        commits: { kind: "ok", ahead: 1 },
        branch: { kind: "detached", orphans: { kind: "ok", count: 1 } },
      },
      NONE,
      requestFor(GIT_CLEAN, NONE),
      "どのブランチにも無いコミットが 1 件あるので消さない（detached HEAD）",
    ],
    [
      "読めない未コミット",
      { ...GIT_CLEAN, uncommitted: { kind: "unreadable" } },
      NONE,
      requestFor(GIT_CLEAN, NONE),
      "未コミットの変更を読めなかったので消さない",
    ],
  ] satisfies readonly [string, WorktreeGitInspection, WorktreeRooms, RemoveRequest, string][])(
    "%sは断る",
    (_name, git, rooms, request, reason) => {
      expect(removalDecision({ git, rooms }, request)).toEqual({ kind: "refuse", reason })
    },
  )

  test.each([
    ["きれいでサブモジュール無し", GIT_CLEAN, NONE, { stop: [], force: false, branch: "repo-3" }],
    [
      "きれいでサブモジュールあり",
      { ...GIT_CLEAN, submodules: { kind: "ok", paths: ["vendor/sub"], unpushed: [] } },
      NONE,
      { stop: [], force: true, branch: "repo-3" },
    ],
    ["捨てる指示を受けた", GIT_DIRTY, NONE, { stop: [], force: true, branch: "repo-3" }],
    ["ハブが起こした部屋がある", GIT_CLEAN, ROOM, { stop: [4], force: false, branch: "repo-3" }],
    [
      "本体のチェックアウトに無いマージ済み",
      {
        ...GIT_CLEAN,
        branch: { kind: "merged", name: "repo-5", base: "origin/main", inHead: false },
      },
      NONE,
      { stop: [], force: false, branch: "repo-5" },
    ],
    ...(
      [
        { kind: "unmerged", name: "repo-4" },
        { kind: "default", name: "main" },
        { kind: "unreadable", name: "repo-4" },
        { kind: "detached", orphans: { kind: "ok", count: 0 } },
      ] satisfies readonly WorktreeGitInspection["branch"][]
    ).map((branch): [string, WorktreeGitInspection, WorktreeRooms, object] => [
      `ブランチが ${branch.kind}`,
      { ...GIT_CLEAN, branch },
      NONE,
      { stop: [], force: false },
    ]),
  ] satisfies readonly [string, WorktreeGitInspection, WorktreeRooms, object][])(
    "%sなら消す",
    (_name, git, rooms, expected) => {
      expect(removalDecision({ git, rooms }, requestFor(git, rooms))).toEqual({
        kind: "remove",
        ...expected,
      })
    },
  )
})

describe("removalNotice", () => {
  test.each([
    [
      { kind: "unmerged", name: "repo-4" },
      undefined,
      "ブランチ repo-4 は残した（main にマージしていない）",
    ],
    [{ kind: "default", name: "main" }, undefined, "ブランチ main は既定のブランチなので残した"],
    [
      { kind: "unreadable", name: "repo-4" },
      undefined,
      "ブランチ repo-4 は残した（マージを確かめられなかった）",
    ],
    [
      { kind: "merged", name: "repo-5", base: "origin/main", inHead: false },
      "error: the branch 'repo-5' is not fully merged",
      "ブランチ repo-5 は残した（git branch -d が断った: error: the branch 'repo-5' is not fully merged）",
    ],
    [{ kind: "merged", name: "repo-3", base: "main", inHead: true }, undefined, ""],
    [{ kind: "detached", orphans: { kind: "ok", count: 0 } }, undefined, ""],
  ] satisfies readonly [WorktreeGitInspection["branch"], string | undefined, string][])(
    "%o（-d の断り %s）は「%s」",
    (branch, branchRefusal, notice) => {
      expect(
        removalNotice(
          { ...GIT_CLEAN, branch },
          { kind: "removed", ...(branchRefusal === undefined ? {} : { branchRefusal }) },
        ),
      ).toBe(notice)
    },
  )
})
