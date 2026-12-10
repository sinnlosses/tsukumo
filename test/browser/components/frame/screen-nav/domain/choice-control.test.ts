import { describe, expect, it } from "vitest"

import {
  CHOICE_ROOM,
  choiceControlOf,
} from "../../../../../../src/browser/components/frame/screen-nav/domain/choice-control.ts"
import { MOTION_PREFERENCE_LABELS } from "../../../../../../src/browser/components/frame/screen-nav/domain/motion-preference.ts"
import {
  FIGURE_PREFERENCE_LABELS,
  PROGRESS_NUDGE_LABELS,
  WAITING_LINE_LABELS,
} from "../../../../../../src/browser/components/frame/screen-nav/domain/setting-label.ts"
import { REVEAL_SPEED_LABELS } from "../../../../../../src/browser/domain/reveal-speed.ts"

const ROOM = CHOICE_ROOM.settings.px

describe("choiceControlOf", () => {
  it("選択肢が1個や5個なら、短くてもプルダウン", () => {
    expect(choiceControlOf(["架空"], ROOM)).toBe("select")
    expect(choiceControlOf(["一", "二", "三", "四", "五"], ROOM)).toBe("select")
  })

  it("選択肢が2〜4個で幅に収まれば区切りボタン", () => {
    expect(choiceControlOf(["する", "しない"], ROOM)).toBe("segmented")
    expect(choiceControlOf(["1分", "2分", "5分", "出さない"], ROOM)).toBe("segmented")
  })

  it("4個でもラベルが長くて幅を超えればプルダウン", () => {
    expect(
      choiceControlOf(["架空のとても長い選択肢", "架空の長い選択肢", "架空の選択肢", "架空"], ROOM),
    ).toBe("select")
  })

  it("見積もり＋8px がちょうど幅なら区切りボタン、1px 足りなければプルダウン", () => {
    const labels = ["ab", "cd"]
    const exact = (1 + 1) * 12 + 2 * 16 + 1 * 2 + 8 + 8

    expect(choiceControlOf(labels, exact)).toBe("segmented")
    expect(choiceControlOf(labels, exact - 1)).toBe("select")
  })

  it.each([
    ["図の既定", FIGURE_PREFERENCE_LABELS],
    ["書き上げる速さ", REVEAL_SPEED_LABELS],
    ["動き", MOTION_PREFERENCE_LABELS],
    ["待ちの一言", WAITING_LINE_LABELS],
    ["進み具合の催促", PROGRESS_NUDGE_LABELS],
  ] as const)("%s の選択肢は設定の面の幅で区切りボタンになる", (_, table) => {
    expect(
      choiceControlOf(
        table.map(([, label]) => label),
        ROOM,
      ),
    ).toBe("segmented")
  })
})
