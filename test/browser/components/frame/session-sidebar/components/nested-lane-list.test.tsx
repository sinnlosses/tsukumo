import { screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type { SessionOverview } from "../../../../../../src/shared/session/session-overview.ts"
import { checkedLaneTaskId } from "../../../../../fixture/lane.ts"
import { fakeSessionOverview } from "../../../../../fixture/session-overview.ts"
import { putOverviews, renderSessionSidebar } from "../../../../session-sidebar-harness.tsx"

const LANES: SessionOverview["lanes"] = [
  {
    taskId: checkedLaneTaskId("T-a"),
    title: "架空の索引",
    seat: 1,
    position: "2/4",
    speech: "架空の索引を読んでいるところ。",
  },
  { taskId: checkedLaneTaskId("T-b"), title: "架空の並び順", seat: 2, position: "1/3" },
]

const origin = (slot: number): SessionOverview =>
  fakeSessionOverview(slot, {
    lanes: LANES,
    character: { name: "架空の精霊", face: "/character/a/f.png" },
  })

const laneList = () => screen.getByRole("list", { name: /のレーン$/u })
const laneRows = () => within(laneList()).getAllByRole("listitem")

describe("サイドバーのレーンの入れ子の行", () => {
  it("起点の行の下に、顔・席の番号・タスクの ID・題・位置・最新の一言を席の順に並べる", () => {
    renderSessionSidebar([fakeSessionOverview(1), origin(2)])

    const [first, second] = laneRows()

    expect(laneRows()).toHaveLength(2)
    expect(first?.textContent).toBe("1T-a架空の索引2/4架空の索引を読んでいるところ。")
    expect(second?.textContent).toBe("2T-b架空の並び順1/3")
    expect(within(laneList()).getAllByRole("img", { name: "架空の精霊" })).toHaveLength(2)
  })

  it("起点のセッションを選んでいるあいだは、一言を畳む", () => {
    renderSessionSidebar([origin(1)])

    expect(laneRows()).toHaveLength(2)
    expect(screen.queryByText("架空の索引を読んでいるところ。")).toBeNull()
  })

  it("レーンが無くなると、入れ子の行が消える", () => {
    renderSessionSidebar([fakeSessionOverview(1), origin(2)])

    putOverviews([fakeSessionOverview(1), fakeSessionOverview(2)])

    expect(screen.queryByRole("list", { name: /のレーン$/u })).toBeNull()
  })
})
