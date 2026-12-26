import { describe, expect, it } from "vitest"

import { createWorktreeActivities } from "../../../../src/server/worktree/core/worktree-activity.ts"

const REPOSITORY = "/架空/本体"
const PLACE = "/架空/本体-2"
const OWNER = { name: "本体-2", repository: REPOSITORY }

describe("createWorktreeActivities", () => {
  it("起こす占有は同じ cwd に重ねられ、全部を解放するまでその作業ツリーを消せない", () => {
    const activities = createWorktreeActivities()
    const releaseFirst = activities.occupyForOpening(`${PLACE}/src`)
    const releaseSecond = activities.occupyForOpening(`${PLACE}/src`)

    releaseFirst?.()
    expect(activities.occupyForRemoval(PLACE)).toBeUndefined()

    releaseSecond?.()
    expect(activities.occupyForRemoval(PLACE)).toBeDefined()
  })

  it.each([
    {
      name: "作っている",
      occupy: (activities: ReturnType<typeof createWorktreeActivities>) =>
        activities.occupyForCreation(PLACE, OWNER)?.finish,
    },
    {
      name: "消している",
      occupy: (activities: ReturnType<typeof createWorktreeActivities>) =>
        activities.occupyForRemoval(PLACE),
    },
  ])("$name あいだは、そのパスと下の cwd を断り、親と名前の似たパスは受ける", ({ occupy }) => {
    const activities = createWorktreeActivities()
    const release = occupy(activities)

    expect(activities.occupyForOpening(PLACE)).toBeUndefined()
    expect(activities.occupyForOpening(`${PLACE}/src`)).toBeUndefined()
    expect(activities.occupyForCreation(PLACE, OWNER)).toBeUndefined()
    expect(activities.occupyForRemoval(PLACE)).toBeUndefined()
    expect(activities.occupyForRemoval("/架空")).toBeUndefined()
    expect(activities.occupyForOpening("/架空")).toBeDefined()
    expect(activities.occupyForOpening(`${PLACE}0`)).toBeDefined()

    release?.()
    expect(activities.occupyForOpening(PLACE)).toBeDefined()
  })

  it("作っている段と失敗の理由を、そのリポジトリの作成として返し、作り直すと id を替える", () => {
    const activities = createWorktreeActivities()
    const occupation = activities.occupyForCreation(PLACE, OWNER)
    occupation?.enter("install")
    const created = { id: occupation?.id, place: PLACE, name: "本体-2" }
    expect(activities.creationsOf(REPOSITORY)).toEqual([
      { ...created, state: { kind: "creating", step: "install" } },
    ])
    expect(activities.creationsOf("/架空/別")).toEqual([])

    occupation?.fail("架空の理由")

    expect(activities.creationsOf(REPOSITORY)).toEqual([
      { ...created, state: { kind: "creation-failed", message: "架空の理由" } },
    ])

    expect(activities.occupyForCreation(PLACE, OWNER)?.id).not.toBe(created.id)
  })

  it("失敗の記録は何も占有せず、次の操作が上書きする", () => {
    const activities = createWorktreeActivities()
    activities.occupyForCreation(PLACE, OWNER)?.fail("架空の理由")

    activities.occupyForOpening(PLACE)?.()

    expect(activities.creationsOf(REPOSITORY)).toEqual([])
  })

  it("消せるのは失敗の記録だけで、作っている最中のものは残る", () => {
    const activities = createWorktreeActivities()
    const occupation = activities.occupyForCreation(PLACE, OWNER)

    activities.dismissCreation(PLACE)
    expect(activities.creationsOf(REPOSITORY)).toHaveLength(1)

    occupation?.fail("架空の理由")
    activities.dismissCreation(PLACE)
    expect(activities.creationsOf(REPOSITORY)).toEqual([])
  })
})
