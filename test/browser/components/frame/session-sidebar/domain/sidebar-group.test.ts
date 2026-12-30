import { describe, expect, it } from "vitest"

import {
  overviewsInRowOrder,
  type SidebarGroup,
  type SidebarGroupRow,
  sidebarGroupsOf,
} from "../../../../../../src/browser/components/frame/session-sidebar/domain/sidebar-group.ts"
import type { SessionOverview } from "../../../../../../src/shared/session/session-overview.ts"
import type { SessionRestoration } from "../../../../../../src/shared/session/session-restoration.ts"
import type { WorktreeCreation } from "../../../../../../src/shared/worktree/worktree-creation.ts"
import type { WorktreeList } from "../../../../../../src/shared/worktree/worktree-list.ts"
import { checkedLaneTaskId } from "../../../../../fixture/lane.ts"
import { fakeSessionOverview } from "../../../../../fixture/session-overview.ts"
import { checkedSessionSlot } from "../../../../../fixture/session-slot.ts"

/** 本体・作業-2・レーンのある架空のリポジトリ1つと、番号 → 作業ツリーのパス（git の外は null）。 */
function listOf(
  placements: readonly (readonly [number, string | null])[] = [],
  creations: readonly WorktreeCreation[] = [],
): WorktreeList {
  return {
    home: "/架空のホーム",
    repositories: [
      {
        name: "本体",
        path: "/架空/本体",
        worktrees: [
          { path: "/架空/本体", branch: "main", removable: false },
          {
            path: "/架空/lane-1",
            lane: { task: "架空甲", state: "LEFTOVER" },
            removable: false,
          },
          { path: "/架空/作業-2", branch: "作業-2", removable: true },
        ],
        lanesReadable: true,
        creations,
      },
    ],
    placements: placements.map(([slot, worktree]) => ({
      slot: checkedSessionSlot(slot),
      ...(worktree === null ? {} : { worktree }),
    })),
  }
}

function groupsOf(
  overviews: readonly SessionOverview[],
  list?: WorktreeList,
  restorations: readonly SessionRestoration[] = [],
): readonly SidebarGroup[] {
  return sidebarGroupsOf({ overviews, restorations }, list)
}

/** 群ごとの見出しの種類と、行の種類と中身の1語。 */
function outlineOf(groups: readonly SidebarGroup[]) {
  return groups.map(({ heading, sessionCount, rows, vacants }) => ({
    heading: heading.kind === "repository" ? heading.name : heading.kind,
    sessionCount,
    rows: rows.map(outlineOfRow),
    ...(vacants.length > 0 && { vacants: vacants.map(outlineOfRow) }),
  }))
}

function outlineOfRow(row: SidebarGroupRow): string {
  switch (row.kind) {
    case "session":
      return `session ${String(row.overview.slot)}`
    case "restoration":
      return `${row.restoration.state.kind} ${String(row.restoration.slot)}`
    case "lane":
      return `lane ${row.task}`
    case "vacant":
      return `vacant ${row.name}`
    case "creation":
      return `${row.creation.state.kind} ${row.creation.name}`
  }
}

const at = (slot: number, cwd: string) => fakeSessionOverview(slot, { cwd })

function creationAt(place: string, state: WorktreeCreation["state"]): WorktreeCreation {
  return { id: 1, place, name: place.replace("/架空/", ""), state }
}

describe("sidebarGroupsOf", () => {
  it("セッションが 0 件でも群を残し、本体の行は出したまま、ほかの空いた作業ツリーを畳む分に分ける", () => {
    expect(outlineOf(groupsOf([], listOf()))).toEqual([
      {
        heading: "本体",
        sessionCount: 0,
        rows: ["vacant 本体", "lane 架空甲"],
        vacants: ["vacant 作業-2"],
      },
    ])
  })

  it("作業ツリーの順に並べ、同じ作業ツリーの件は概況の順で続け、レーンの行はその件より先に置く", () => {
    const groups = groupsOf(
      [at(1, "/架空/作業-2"), at(2, "/架空/本体/src"), at(3, "/架空/lane-1"), at(4, "/架空/本体")],
      listOf([
        [1, "/架空/作業-2"],
        [2, "/架空/本体"],
        [3, "/架空/lane-1"],
        [4, "/架空/本体"],
      ]),
    )

    expect(outlineOf(groups)).toEqual([
      {
        heading: "本体",
        sessionCount: 4,
        rows: ["session 2", "session 4", "lane 架空甲", "session 3", "session 1"],
      },
    ])
    expect(overviewsInRowOrder(groups).map(({ slot }) => slot)).toEqual([2, 4, 3, 1])
  })

  it("入れ子の行に出ているレーンは、件の無い作業ツリーのレーンの行を出さない", () => {
    const list = listOf()
    const nested = fakeSessionOverview(1, {
      cwd: "/架空/本体",
      lanes: [{ taskId: checkedLaneTaskId("T-a"), title: "架空の索引", seat: 1, position: "" }],
    })
    const groups = groupsOf([nested], {
      ...list,
      repositories: list.repositories.map((repository) => ({
        ...repository,
        worktrees: repository.worktrees.map((worktree) =>
          worktree.lane === undefined
            ? worktree
            : { ...worktree, lane: { task: "T-a", state: "ACTIVE" } },
        ),
      })),
    })

    expect(outlineOf(groups)).toMatchObject([{ rows: ["session 1"], vacants: ["vacant 作業-2"] }])
  })

  it("git の外の件は「ほかのディレクトリ」の群、一覧にまだ無い件は見出しの無い末尾に置く", () => {
    const groups = groupsOf(
      [at(1, "/架空/新しい場所"), at(2, "/架空/git の外"), at(3, "/架空/本体")],
      listOf([
        [2, null],
        [3, "/架空/本体"],
      ]),
    )

    expect(outlineOf(groups)).toMatchObject([
      { heading: "本体", rows: ["session 3", "lane 架空甲"], vacants: ["vacant 作業-2"] },
      { heading: "elsewhere", rows: ["session 2"] },
      { heading: "none", rows: ["session 1"] },
    ])
  })

  it("一覧にまだ無い件と、番号を使い回した件は、cwd の一致する作業ツリーに置く", () => {
    const groups = groupsOf(
      [at(1, "/架空/作業-2"), at(2, "/架空/本体")],
      listOf([[1, "/架空/本体"]]),
    )

    expect(outlineOf(groups)).toMatchObject([{ rows: ["session 2", "lane 架空甲", "session 1"] }])
  })

  it("作っている作業ツリーは、一覧に出る前は末尾、出たあとはその場所に1行だけ置き、件が加われば件の行にする", () => {
    const creations = [
      creationAt("/架空/作業-2", { kind: "creation-failed", message: "架空の理由" }),
      creationAt("/架空/作業-3", { kind: "creating", step: "fetch" }),
    ]

    expect(outlineOf(groupsOf([], listOf([], creations)))).toMatchObject([
      {
        rows: ["vacant 本体", "lane 架空甲", "creation-failed 作業-2", "creating 作業-3"],
      },
    ])
    expect(outlineOf(groupsOf([at(1, "/架空/作業-2")], listOf([], creations)))).toMatchObject([
      { rows: ["lane 架空甲", "session 1", "creating 作業-3"] },
    ])
  })

  it("戻す件は同じ作業ツリーの件のあとに置いて空きの行に替え、cwd の作業ツリーが一覧に無ければ末尾の群に置く", () => {
    const groups = groupsOf([at(1, "/架空/本体")], listOf(), [
      { slot: checkedSessionSlot(4), cwd: "/架空/作業-2", state: { kind: "restoring" } },
      {
        slot: checkedSessionSlot(2),
        cwd: "/架空/消えた場所",
        state: { kind: "failed", reason: "cwd-missing" },
      },
      {
        slot: checkedSessionSlot(3),
        cwd: "/架空/本体",
        state: { kind: "failed", reason: "occupied" },
      },
    ])

    expect(outlineOf(groups)).toEqual([
      {
        heading: "本体",
        sessionCount: 1,
        rows: ["session 1", "failed 3", "lane 架空甲", "restoring 4"],
      },
      { heading: "none", sessionCount: 0, rows: ["failed 2"] },
    ])
  })

  it("一覧が届くまでは、全件を見出しの無い1つの群に概況の順で並べる", () => {
    expect(outlineOf(groupsOf([at(2, "/架空/本体"), at(1, "/架空/作業-2")]))).toEqual([
      { heading: "none", sessionCount: 2, rows: ["session 2", "session 1"] },
    ])
  })
})
