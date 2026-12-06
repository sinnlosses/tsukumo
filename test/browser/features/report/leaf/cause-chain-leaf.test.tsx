import { cleanup, screen, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

type CauseChainPart = Extract<A2uiReportComponent, { readonly component: "CauseChain" }>
type ChainLink = CauseChainPart["links"][number]

const ROLE_LABEL = /^(症状|なぜ|根本の原因|対処)$/

const LINKS = [
  {
    text: "架空の段1",
    evidence: "架空の根拠1",
    certainty: "confirmed",
    howToVerify: "架空の手順0",
  },
  { text: "架空の段2", evidence: "架空の根拠2", certainty: "inferred", howToVerify: "架空の手順2" },
  {
    text: "架空の段3",
    evidence: "架空の根拠3",
    certainty: "unverified",
    howToVerify: "架空の手順3",
  },
] as const satisfies readonly ChainLink[]

function drawn(overrides: Partial<CauseChainPart> = {}) {
  const part: CauseChainPart = {
    id: "cc",
    component: "CauseChain",
    title: "架空の原因の連鎖",
    symptom: { text: "架空の症状", evidence: "架空の記録" },
    links: [...LINKS],
    fix: { text: "架空の直し", evidence: "架空の再生で 0 件", state: "done" },
    ruledOut: [{ hypothesis: "架空の仮説", reason: "架空の打ち消し" }],
    fold: "",
    aside: "",
    ...overrides,
  }
  const { container } = renderDirectLeaf(part)
  const chain = container.querySelector("ol")
  const rows = chain === null ? [] : within(chain).getAllByRole("listitem")
  return { container, rows }
}

const roleOf = (row: HTMLElement): string | null => within(row).getByText(ROLE_LABEL).textContent

describe("CauseChain の部品", () => {
  it("症状・段・対処の行が読む順に並び、除外した仮説が連鎖の下に出る", () => {
    const { container, rows } = drawn()

    expect(rows.map((row) => roleOf(row))).toEqual(["症状", "なぜ", "なぜ", "根本の原因", "対処"])
    expect(
      rows.map((row) => within(row).getByText(/^架空の(症状|段\d|直し)$/).textContent),
    ).toEqual(["架空の症状", "架空の段1", "架空の段2", "架空の段3", "架空の直し"])
    const text = container.textContent ?? ""
    expect(text.indexOf("架空の直し")).toBeLessThan(text.indexOf("除外した仮説"))
    expect(text.indexOf("除外した仮説")).toBeLessThan(text.indexOf("架空の仮説"))
    expect(text).toContain("架空の打ち消し")
  })

  it("1 段だけの連鎖では、その段が根本の原因になる", () => {
    const { rows } = drawn({ links: [LINKS[0]] })

    expect(rows.map((row) => roleOf(row))).toEqual(["症状", "根本の原因", "対処"])
  })

  it("段ごとに根拠と確度の印が出て、症状は確定の印を持つ", () => {
    const { rows } = drawn()

    expect(rows.slice(0, 4).map((row) => row.textContent)).toEqual([
      expect.stringMatching(/架空の記録.*確定/),
      expect.stringMatching(/架空の根拠1.*確定/),
      expect.stringMatching(/架空の根拠2.*推測/),
      expect.stringMatching(/架空の根拠3.*未確認/),
    ])
  })

  it("確かめ方は確定でない段にだけ出る", () => {
    const { rows } = drawn()

    expect(rows.map((row) => row.textContent?.includes("確かめ方"))).toEqual([
      false,
      false,
      true,
      true,
      false,
    ])
    expect(screen.queryByText(/架空の手順0/)).toBeNull()
    expect(rows[2]?.textContent).toContain("架空の手順2")
  })

  it("対処と除外した仮説の無い形では、その区画が出ない", () => {
    const { container, rows } = drawn({ fix: undefined, ruledOut: [] })

    expect(rows.map((row) => roleOf(row))).toEqual(["症状", "なぜ", "なぜ", "根本の原因"])
    expect(container.textContent).not.toContain("除外した仮説")
  })

  it.each([
    ["done", "実施済み"],
    ["proposed", "提案"],
  ] as const)("対処の状態 %s は %s の印になる", (state, label) => {
    const { rows } = drawn({ fix: { text: "架空の直し", evidence: "", state } })

    expect(rows.at(-1)?.textContent).toContain(label)
  })
})
