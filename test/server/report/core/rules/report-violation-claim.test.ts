import { describe, expect, it } from "vitest"

import { reportViolations } from "../../../../../src/server/report/core/rules/report-violation.ts"
import type { LeafComponent } from "../../../../../src/shared/report/report-block.ts"
import { draft } from "../../../../fixture/report-draft-block.ts"

const claim = (certainty: "confirmed" | "inferred" | "unverified", howToVerify: string) => ({
  claim: "架空の主張",
  certainty,
  basis: "架空の根拠",
  howToVerify,
  question: "",
  source: "",
})

const claims = (...items: ReturnType<typeof claim>[]): LeafComponent => ({
  kind: "claims",
  items,
  fold: "",
  aside: "",
})

const chain = (...links: ReturnType<typeof claim>[]): LeafComponent => ({
  kind: "causeChain",
  title: "架空の原因",
  symptom: { text: "架空の症状", evidence: "架空の記録" },
  links: links.map(({ claim: text, basis: evidence, certainty, howToVerify }) => ({
    text,
    evidence,
    certainty,
    howToVerify,
  })),
  ruledOut: [],
  fold: "",
  aside: "",
})

describe("claim-without-how", () => {
  it("確定でない Claims の項目と CauseChain の段の確かめ方の欠けを数え、確定は数えない", () => {
    const report = draft([
      claims(claim("inferred", ""), claim("unverified", "  "), claim("confirmed", "")),
      chain(claim("confirmed", ""), claim("inferred", "")),
    ])

    expect(reportViolations(report)).toEqual([{ kind: "claim-without-how", count: 3 }])
  })

  it("確かめ方があれば数えない", () => {
    const report = draft([
      claims(claim("inferred", "架空の手順")),
      chain(claim("unverified", "架空の手順")),
    ])

    expect(reportViolations(report)).toEqual([])
  })
})
