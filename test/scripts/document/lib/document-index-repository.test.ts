import { describe, expect, it } from "vitest"

import { readIndexStates } from "../../../../scripts/document/lib/document-index-repository.ts"
import { REPOSITORY_ROOT } from "../../../../scripts/shared/repository-root.ts"

const STATES = readIndexStates(REPOSITORY_ROOT)

describe("設計判断の表", () => {
  it("すべての ADR が、題の次の空でない行に有効なステータスを持つ", () => {
    const decision = STATES.find(({ kind }) => kind === "decision")
    const withoutStatus = (decision?.expected ?? [])
      .filter(([, , status]) => status === "")
      .map(([path]) => path)

    expect(withoutStatus).toEqual([])
  })
})

describe("親の文書の子の一覧", () => {
  for (const { name, expected } of STATES.filter(({ kind }) => kind === "child-list")) {
    it(`${name} は、子が1つ以上あり、どの子にも説明がある`, () => {
      expect(expected.length).toBeGreaterThan(0)
      expect(expected.filter(([, description = ""]) => description === "")).toEqual([])
    })

    it(`${name} の説明は、どれも句点で終わる（直すのは子の \`責務:\`）`, () => {
      expect(expected.filter(endsMidSentence)).toEqual([])
    })

    it(`${name} の説明は、「〜の前半。」「〜の後半。」「〜の中ほど。」だけの文でない（直すのは子の \`責務:\`）`, () => {
      expect(expected.filter(namesOnlyPosition)).toEqual([])
    })
  }
})

function endsMidSentence([, description = ""]: readonly string[]): boolean {
  return !description.endsWith("。")
}

function namesOnlyPosition([, description = ""]: readonly string[]): boolean {
  return /の(?:前半|後半|中ほど)。$/u.test(description)
}
