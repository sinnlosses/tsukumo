import { readFileSync } from "node:fs"

import { entries } from "remeda"
import { describe, expect, inject, it } from "vitest"

import {
  COUNT_LEDGERS,
  countLedgerPath,
  parseFloor,
  raisedTotal,
} from "../../scripts/shared/count-ledger.ts"
import { REPOSITORY_ROOT } from "../../scripts/shared/repository-root.ts"

describe("件数の台帳", () => {
  it.each(entries(COUNT_LEDGERS))(
    "%s の実数は、台帳ファイルの基底値と理由行の合計を超えない",
    (name, ledger) => {
      const floor = parseFloor(readFileSync(`${REPOSITORY_ROOT}/${countLedgerPath(name)}`, "utf8"))
      const actual = ledger.measure(inject("sourceTable"))
      const allowed = floor + raisedTotal(ledger)

      expect(
        actual,
        `${name} が増えた（実数 ${actual}・上限 ${allowed}）。${ledger.increasedHint}。やむを得ないなら scripts/shared/count-ledger.ts の COUNT_LEDGERS の raises に理由つきの行を足す`,
      ).toBeLessThanOrEqual(allowed)
    },
  )
})
