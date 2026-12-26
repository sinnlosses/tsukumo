import { describe, expect, it } from "vitest"

import { occupySessionPlace } from "../../../../src/server/worktree/core/session-opening.ts"
import { createWorktreeActivities } from "../../../../src/server/worktree/core/worktree-activity.ts"
import { FRAME_ERROR_REASON } from "../../../../src/shared/frame-error-reason.ts"
import { fakeWorktreeRepository } from "../../../fixture/worktree-list.ts"

const REPOSITORY = fakeWorktreeRepository({
  worktrees: [
    { path: "/架空/本体", removable: false },
    { path: "/架空/本体-2", removable: true },
    { path: "/架空/lane", lane: { task: "架空甲", state: "ACTIVE" }, removable: false },
  ],
})

function start() {
  const activities = createWorktreeActivities()
  const occupy = (cwd: string) =>
    occupySessionPlace(cwd, {
      activities,
      openedWorkplace: (opened) =>
        ["/架空/開いている", "/架空/lane-9"].includes(opened)
          ? { cwd: opened, from: "開いている件" }
          : undefined,
      readRepositories: () => Promise.resolve([REPOSITORY]),
      workplaceAt: (listed) => ({ cwd: listed, from: "一覧" }),
      realPathOf: (path) => Promise.resolve(path),
    })
  return { activities, occupy }
}

describe("occupySessionPlace", () => {
  it.each([
    { cwd: "/架空/開いている", from: "開いている件" },
    { cwd: "/架空/本体-2", from: "一覧" },
  ])("$cwd は $from の作業場所で受け、解放するまで占有する", async ({ cwd, from }) => {
    const { activities, occupy } = start()

    const occupation = await occupy(cwd)

    expect(occupation).toMatchObject({ kind: "occupied", workplace: { cwd, from } })
    expect(activities.occupyForRemoval(cwd)).toBeUndefined()
    if (occupation.kind === "occupied") {
      occupation.release()
    }
    expect(activities.occupyForRemoval(cwd)).toBeDefined()
  })

  it.each([
    { name: "レーンの作業ツリー", cwd: "/架空/lane" },
    { name: "一覧に無いパス", cwd: "/架空/本体-3" },
    { name: "作業ツリーの中のディレクトリ", cwd: "/架空/本体-2/src" },
  ])("$name は断り、占有を残さない", async ({ cwd }) => {
    const { activities, occupy } = start()

    expect(await occupy(cwd)).toEqual({
      kind: "refused",
      reason: FRAME_ERROR_REASON.sessionAddCwdUnlisted,
    })
    expect(activities.occupyForRemoval(cwd)).toBeDefined()
  })

  it("作っている最中の作業ツリーは断る", async () => {
    const { activities, occupy } = start()
    activities.occupyForCreation("/架空/本体-2", { name: "本体-2", repository: "/架空/本体" })

    expect(await occupy("/架空/本体-2")).toEqual({
      kind: "refused",
      reason: FRAME_ERROR_REASON.sessionAddWorktreeBusy,
    })
  })
})
