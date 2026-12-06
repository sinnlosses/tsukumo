import { describe, expect, test } from "vitest"

import {
  countBySource,
  findHubPaths,
  findHubReferences,
} from "../../../scripts/document/hub-reference.ts"
import type { SectionReference } from "../../../scripts/document/section-reference.ts"

const HUB = `docs/${"hub"}.md`
const CHILD = `docs/${"hub"}/${"child"}.md`
const PLAIN = `docs/${"plain"}.md`

function reference(sourcePath: string, targetPath: string): SectionReference {
  return { sourcePath, line: 1, targetPath, section: undefined, phrase: "句" }
}

describe("findHubPaths", () => {
  test("子のディレクトリに .md を持つファイルだけをハブにする", () => {
    expect([...findHubPaths([HUB, CHILD, PLAIN])]).toEqual([HUB])
  })

  test("名前の前半が同じだけのファイルは子にしない", () => {
    expect([...findHubPaths([HUB, `docs/${"hub"}-other.md`])]).toEqual([])
  })
})

describe("findHubReferences と countBySource", () => {
  const references = [
    reference("a.md", HUB),
    reference("a.md", HUB),
    reference("b.md", CHILD),
    reference("b.md", HUB),
  ]

  test("ハブを指す参照だけを残し、書いているファイルごとに数える", () => {
    const hubReferences = findHubReferences(references, new Set([HUB]))
    expect(countBySource(hubReferences)).toEqual({ "a.md": 2, "b.md": 1 })
  })
})
