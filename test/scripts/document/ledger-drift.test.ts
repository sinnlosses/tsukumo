import { describe, expect, test } from "vitest"

import { describeLedgerDrifts } from "../../../scripts/document/ledger-drift.ts"

const HINTS = { increased: "増えた" }

describe("describeLedgerDrifts", () => {
  test("凍結した件数と同じなら食い違いなし", () => {
    expect(describeLedgerDrifts({ "a.md": 2 }, { "a.md": 2 }, HINTS)).toEqual([])
  })

  test("件数が増えたファイルと例外リストに無いファイルを、パスの順に増えたときの文で返す", () => {
    expect(describeLedgerDrifts({ "new.md": 1, "a.md": 3 }, { "a.md": 2 }, HINTS)).toEqual([
      "a.md: 凍結 2 件 → 実際 3 件（増えた）",
      "new.md: 凍結 0 件 → 実際 1 件（増えた）",
    ])
  })

  test("件数が減っても落とさない（整形が例外リストの件数を下げる）", () => {
    expect(describeLedgerDrifts({ "a.md": 1 }, { "a.md": 2, "gone.md": 4 }, HINTS)).toEqual([])
  })
})
