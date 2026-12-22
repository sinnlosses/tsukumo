// ハブのページへ渡す表示の形（`HubSnapshot`）を、部屋・行・作業ツリー・追加の選択肢から組む純粋な関数を検証する。

import { describe, expect, test } from "vitest"

import { buildHubSnapshot, type HubView } from "../../../scripts/hub/hub-snapshot.ts"
import type { RoomRepository } from "../../../scripts/hub/room-grid.ts"
import type { RepositoryWorktrees } from "../../../scripts/hub/room-group.ts"
import type { RoomOwner, RoomSlot } from "../../../scripts/hub/room-slot.ts"
import type { WorktreeCreationChoice } from "../../../scripts/hub/worktree-create.ts"
import { hubSnapshotSchema } from "../../../src/browser/components/page/hub/domain/hub-snapshot.ts"

const HOME = "/架空のホーム"
const ALPHA = { name: "alpha", path: "~/alpha" } satisfies RoomRepository
const FAKE_TOKEN = "fake0000aaaa1111bbbb2222cccc3333"

function room(port: number, owner: RoomOwner, worktree: string): RoomSlot {
  return {
    kind: "running",
    room: {
      port,
      name: `架空の間 ${String(port)}`,
      url: `http://127.0.0.1:${String(port)}/?t=${FAKE_TOKEN}`,
      cwd: `${HOME}/${worktree}`,
      worktree,
      branch: `${worktree}-branch`,
      repository: ALPHA,
    },
    owner,
  }
}

const SPAWNED: RoomOwner = {
  kind: "spawned",
  child: { index: 2, pid: 102, cwd: `${HOME}/alpha-2`, logPath: "/架空/2.log" },
}

const REPOSITORIES: readonly RepositoryWorktrees[] = [
  {
    repository: ALPHA,
    worktrees: [
      { path: `${HOME}/alpha`, branch: "main", cwds: [`${HOME}/alpha`] },
      { path: `${HOME}/alpha-2`, branch: "alpha-2-branch", cwds: [`${HOME}/alpha-2`] },
      { path: `${HOME}/alpha-3`, branch: "feature", cwds: [] },
      { path: `${HOME}/alpha-4`, cwds: [], lane: { task: "架空のタスク", state: "LEFTOVER" } },
      { path: `${HOME}/alpha-5`, cwds: [`${HOME}/alpha-5`] },
    ],
  },
]

const CREATION = {
  repository: ALPHA,
  name: "alpha-6",
  parent: HOME,
  branches: ["main", "feature"],
  defaultBranch: "main",
  hasLockfile: true,
} satisfies WorktreeCreationChoice

const VIEW: HubView = {
  slots: [
    room(7328, SPAWNED, "alpha-2"),
    room(7327, { kind: "external" }, "alpha"),
    {
      kind: "failed",
      reason: "setup",
      message: "架空の理由",
      index: 3,
      cwd: `${HOME}/alpha-5`,
      logPath: "/架空/3.log",
      worktree: "alpha-5",
      repository: ALPHA,
    },
  ],
  repositories: REPOSITORIES,
  addRoom: {
    worktrees: [{ path: `${HOME}/alpha-3`, branch: "feature" }],
    creations: [{ ...CREATION, series: { base: "alpha", min: 2, max: 5 } }],
    home: HOME,
  },
  removableWorktrees: [`${HOME}/alpha-2`, `${HOME}/alpha-3`],
  stopAllRoomPorts: [7328],
  revision: 5,
  canBringToFront: true,
  listWidth: 320,
}

describe("buildHubSnapshot", () => {
  test("組んだ形はページの境界の schema を通る", () => {
    expect(hubSnapshotSchema.safeParse(buildHubSnapshot(VIEW)).success).toBe(true)
  })

  test("部屋は番号の順で、起動トークン入りの URL・場所の字・持ち主の子の番号を持つ", () => {
    const { rooms } = buildHubSnapshot(VIEW)

    expect(rooms).toEqual([
      {
        number: 1,
        port: 7327,
        name: "架空の間 7327",
        url: `http://127.0.0.1:7327/?t=${FAKE_TOKEN}`,
        place: "alpha ・ alpha-branch",
        detail: "架空の間 7327 ・ alpha ・ alpha-branch ・ 7327",
        owner: { kind: "external" },
      },
      {
        number: 2,
        port: 7328,
        name: "架空の間 7328",
        url: `http://127.0.0.1:7328/?t=${FAKE_TOKEN}`,
        place: "alpha-2 ・ alpha-2-branch",
        detail: "架空の間 7328 ・ alpha-2 ・ alpha-2-branch ・ 7328",
        owner: { kind: "spawned", child: 2, worktree: "alpha-2" },
      },
    ])
  })

  test("群の行は作業ツリーの順で、削除の項目・失敗の語・部屋の無い作業ツリー・レーンを字で持つ", () => {
    const [group] = buildHubSnapshot(VIEW).groups

    expect(group?.heading).toEqual({ kind: "repository", name: "alpha", path: "~/alpha" })
    expect(group?.roomCount).toBe(2)
    expect(group?.rows).toEqual([
      {
        kind: "room",
        port: 7327,
        worktree: { path: `${HOME}/alpha`, name: "alpha", place: "~/alpha", removal: "none" },
      },
      {
        kind: "room",
        port: 7328,
        worktree: {
          path: `${HOME}/alpha-2`,
          name: "alpha-2",
          place: "~/alpha-2",
          removal: "stop-and-remove",
        },
      },
      {
        kind: "roomless",
        worktree: {
          path: `${HOME}/alpha-3`,
          name: "alpha-3",
          place: "~/alpha-3",
          removal: "remove",
        },
        branch: "feature",
      },
      {
        kind: "lane",
        task: "架空のタスク",
        name: "alpha-4",
        path: `${HOME}/alpha-4`,
        leftover: true,
      },
      {
        kind: "failed",
        child: 3,
        name: "alpha-5",
        cwd: `${HOME}/alpha-5`,
        label: "起こせなかった",
        note: "依存を入れられなかった（作業ツリーは残した）（架空の理由）",
        restartable: false,
        worktree: { path: `${HOME}/alpha-5`, name: "alpha-5", place: "~/alpha-5", removal: "none" },
      },
    ])
  })

  test("追加の選択肢のパスの字はホームを ~ にし、値の path は実際のパスのまま渡す", () => {
    expect(buildHubSnapshot(VIEW).addRoom).toEqual({
      worktrees: [
        { path: `${HOME}/alpha-3`, name: "alpha-3", detail: "~/alpha-3・ブランチ feature" },
      ],
      creations: [
        {
          repository: ALPHA,
          name: "alpha-6",
          hint: "今ある alpha-2〜5 の次",
          parent: "~",
          branches: ["main", "feature"],
          hasLockfile: true,
        },
      ],
    })
  })

  test.each([
    {
      on: "起動中の行がある",
      slot: {
        kind: "starting",
        step: "room",
        index: 4,
        cwd: `${HOME}/alpha-3`,
        logPath: "/架空/4.log",
        worktree: "alpha-3",
        repository: ALPHA,
      },
      removal: "stop-and-remove",
    },
    {
      on: "外の部屋だけがある",
      slot: room(7329, { kind: "external" }, "alpha-3"),
      removal: "remove",
    },
  ] satisfies readonly {
    readonly on: string
    readonly slot: RoomSlot
    readonly removal: string
  }[])("消せる作業ツリーに「$on」とき、削除の語は $removal", ({ slot, removal }) => {
    const [group] = buildHubSnapshot({
      ...VIEW,
      slots: [slot],
      repositories: [
        {
          repository: ALPHA,
          worktrees: [{ path: `${HOME}/alpha-3`, cwds: [`${HOME}/alpha-3`] }],
        },
      ],
    }).groups
    const worktree = group?.rows
      .flatMap((row) => ("worktree" in row && row.worktree !== undefined ? [row.worktree] : []))
      .find(({ path }) => path === `${HOME}/alpha-3`)

    expect(worktree?.removal).toBe(removal)
  })

  test("準備の失敗に個別の理由が無ければ、失敗の行の説明は理由の表の字だけ", () => {
    const [group] = buildHubSnapshot({
      ...VIEW,
      slots: [
        {
          kind: "failed",
          reason: "worktree",
          index: 3,
          cwd: `${HOME}/alpha-5`,
          logPath: "/架空/3.log",
          worktree: "alpha-5",
          repository: ALPHA,
        },
      ],
    }).groups

    expect(group?.rows.find((row) => row.kind === "failed")).toMatchObject({
      note: "作業ツリーを作れなかった",
    })
  })

  test("部屋の無い作業ツリーにブランチが無ければ、追加の選択肢の字は置き場だけ", () => {
    const { addRoom } = buildHubSnapshot({
      ...VIEW,
      addRoom: { ...VIEW.addRoom, worktrees: [{ path: `${HOME}/alpha-3` }] },
    })

    expect(addRoom.worktrees.map(({ detail }) => detail)).toEqual(["~/alpha-3"])
  })

  test.each([
    { on: "無い", series: undefined, hint: "" },
    {
      on: "最小と最大が同じ",
      series: { base: "alpha", min: 2, max: 2 },
      hint: "今ある alpha-2 の次",
    },
  ])("既定の名前を決めた並びが「$on」とき、名前の添え字は「$hint」", ({ series, hint }) => {
    const { addRoom } = buildHubSnapshot({
      ...VIEW,
      addRoom: {
        ...VIEW.addRoom,
        creations: [series === undefined ? CREATION : { ...CREATION, series }],
      },
    })

    expect(addRoom.creations.map((choice) => choice.hint)).toEqual([hint])
  })

  test("版・元のタブへの有無・全部止めて終わるで止まる部屋・サイドバーの既定の幅をそのまま持つ", () => {
    const snapshot = buildHubSnapshot({ ...VIEW, listWidth: 400 })

    expect([
      snapshot.revision,
      snapshot.canBringToFront,
      snapshot.stopAllRoomPorts,
      snapshot.listWidth,
    ]).toEqual([5, true, [7328], 400])
  })
})
