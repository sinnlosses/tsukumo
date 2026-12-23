import { describe, expect, it } from "vitest"

import { DIAGNOSTIC_FOLDS } from "../../../src/shared/session/session-advance-diagnostic.ts"
import { SETTING_FOLDS } from "../../../src/shared/session/session-advance-setting.ts"
import { LANE_FOLDS } from "../../../src/shared/session/session-advance-workflow.ts"

describe("畳みの族の表", () => {
  it("同じ種類を2つの族に置かない（合わせた表で後の族が黙って上書きするため）", () => {
    const kinds = [SETTING_FOLDS, LANE_FOLDS, DIAGNOSTIC_FOLDS].flatMap((folds) =>
      Object.keys(folds),
    )

    expect(kinds.filter((kind, index) => kinds.indexOf(kind) !== index)).toEqual([])
  })
})
