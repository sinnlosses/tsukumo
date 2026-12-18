import { describe, expect, it } from "vitest"

import {
  countByRange,
  findDateMentions,
  findFrozenMismatches,
  rangeOf,
} from "../../../scripts/document/date-mention.ts"
import { collectDateMentions } from "../../../scripts/document/lib/date-mention-repository.ts"
import { REPOSITORY_ROOT } from "../../../scripts/shared/repository-root.ts"

const SAMPLE_DATE = ["2026", "10", "27"].join("-")
const OTHER_DATE = ["2026", "09", "01"].join("-")

// 日付の行が減ったら `pnpm run format` が値を下げる。増やす変更は通らない。
const FROZEN_DATE_LINE_COUNTS = {
  "architecture/display": 2,
  "architecture/screen-design": 7,
  "architecture/testing": 2,
  requirements: 1,
} as const satisfies Record<string, number>

const MAX_FROZEN_RANGES = 100

describe("findDateMentions", () => {
  it("日付を含む行を拾う", () => {
    expect(findDateMentions("sample.md", `前\n（${SAMPLE_DATE} 決定）\n`)).toEqual([
      { sourcePath: "sample.md", line: 2 },
    ])
  })

  it("日付入りのファイル名は拾わない", () => {
    expect(findDateMentions("sample.md", `![図](mockup-${SAMPLE_DATE}.png)`)).toEqual([])
  })

  it("日付入りのディレクトリのパスは拾わない", () => {
    expect(
      findDateMentions("sample.md", `\`docs/history/mockup/name-${SAMPLE_DATE}/\` を見る`),
    ).toEqual([])
    expect(findDateMentions("sample.md", `docs/history/${SAMPLE_DATE}/index.md`)).toEqual([])
  })

  it("「…」で引いた節名の日付は拾わない", () => {
    expect(findDateMentions("sample.md", `「覆した（${SAMPLE_DATE}）」を見る`)).toEqual([])
  })

  it("同じ行にファイル名があっても、別の日付は拾う", () => {
    expect(
      findDateMentions("sample.md", `mockup-${SAMPLE_DATE}.html と ${OTHER_DATE} 改訂`),
    ).toHaveLength(1)
  })

  it("日付が無ければ空", () => {
    expect(findDateMentions("sample.md", "いまの形だけ")).toEqual([])
  })
})

describe("rangeOf", () => {
  it("範囲を決める", () => {
    expect(rangeOf("docs/architecture/display/aside.md")).toBe("architecture/display")
    expect(rangeOf("docs/architecture/browser.md")).toBe("architecture")
    expect(rangeOf("docs/glossary/block.md")).toBe("glossary")
    expect(rangeOf("docs/architecture.md")).toBe("docs-root")
  })
})

describe("findFrozenMismatches", () => {
  it("増えた・一覧に無い範囲を知らせ、同じ・減ったなら空", () => {
    expect(findFrozenMismatches({ a: 2 }, { a: 2 })).toEqual([])
    expect(findFrozenMismatches({ a: 2 }, { a: 3 })).toHaveLength(1)
    expect(findFrozenMismatches({ a: 2 }, { a: 1 })).toEqual([])
    expect(findFrozenMismatches({}, { b: 1 })).toHaveLength(1)
  })
})

describe("docs/ の日付", () => {
  it("凍結した一覧の項目数が上限以下", () => {
    expect(Object.keys(FROZEN_DATE_LINE_COUNTS).length).toBeLessThanOrEqual(MAX_FROZEN_RANGES)
  })

  it("範囲ごとの日付の行数が、凍結した一覧を超えない", () => {
    expect(
      findFrozenMismatches(
        FROZEN_DATE_LINE_COUNTS,
        countByRange(collectDateMentions(REPOSITORY_ROOT)),
      ),
    ).toEqual([])
  })
})
