import { describe, expect, it } from "vitest"

import type { MiddleTags } from "../../../../../src/browser/features/architecture-map/domain/report-middle-tag.ts"
import { middleTagsExtraHeightOf } from "../../../../../src/browser/features/architecture-map/domain/report-minimap-tag.ts"

const tag = (id: string, title = id): MiddleTags["tags"][number] => ({
  id,
  title,
  count: { added: 0, other: 1 },
})

describe("middleTagsExtraHeightOf", () => {
  it("札が無ければ伸ばさない", () => {
    expect(middleTagsExtraHeightOf({ tags: [], rest: 0 })).toBe(0)
  })

  it("札が増えるほど高くなり、「ほか n つ」の行の分も足す", () => {
    const one = middleTagsExtraHeightOf({ tags: [tag("a")], rest: 0 })
    const two = middleTagsExtraHeightOf({ tags: [tag("a"), tag("b")], rest: 0 })
    const withRest = middleTagsExtraHeightOf({ tags: [tag("a"), tag("b")], rest: 2 })

    expect(two).toBeGreaterThan(one)
    expect(withRest).toBeGreaterThan(two)
  })

  it("長い名前は箱の内側の幅で折り返して高くなる", () => {
    const short = middleTagsExtraHeightOf({ tags: [tag("a")], rest: 0 })
    const long = middleTagsExtraHeightOf({
      tags: [tag("a", "とても長いモジュールの名前がここに入る")],
      rest: 0,
    })

    expect(long).toBeGreaterThan(short)
  })
})
