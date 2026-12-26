import { render, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { directLeafElement } from "../../../../../src/browser/features/report/leaf/direct-leaf-view.tsx"
import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { UNREADABLE_FILE_EXCERPT } from "../../../../../src/shared/repository/file-excerpt.ts"
import { PLAIN_LEAF_VALUE, renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"
import {
  stubRepositoryFileLink,
  type RepositoryFileLinkStub,
} from "../../../../fixture/repository-file-link.tsx"

let stub: RepositoryFileLinkStub | undefined

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  stub?.restore()
  stub = undefined
})

type ReviewPart = Extract<A2uiReportComponent, { readonly component: "ReviewFindings" }>
type Finding = ReviewPart["items"][number]

function finding(overrides: Partial<Finding>): Finding {
  return {
    severity: "major",
    title: "架空の指摘",
    location: "架空/a.ts:1",
    detail: "",
    reproduction: "",
    state: "open",
    ...overrides,
  }
}

function partOf(items: readonly Finding[], dismissed: ReviewPart["dismissed"] = []): ReviewPart {
  return {
    id: "rv",
    component: "ReviewFindings",
    title: "架空のレビュー",
    items: [...items],
    dismissed: [...dismissed],
    fold: "",
    aside: "",
  }
}

function drawn(part: ReviewPart) {
  const { container } = renderDirectLeaf(part)
  return container
}

function groupNames(container: HTMLElement): readonly (string | null)[] {
  return within(container)
    .getAllByRole("group")
    .map((group) => group.getAttribute("aria-label"))
}

describe("ReviewFindings の部品", () => {
  it("群は重大・軽微・見送りの順で、群の中は書いた順に並ぶ", () => {
    const container = drawn(
      partOf(
        [
          finding({ severity: "minor", title: "軽微の1" }),
          finding({ severity: "major", title: "重大の1" }),
          finding({ severity: "major", title: "重大の2" }),
          finding({ severity: "minor", title: "軽微の2" }),
        ],
        [{ title: "架空の疑い", reason: "架空の理由" }],
      ),
    )

    expect(groupNames(container)).toEqual(["重大", "軽微", "見送り"])
    const major = within(container).getByRole("group", { name: "重大" })
    expect(
      within(major)
        .getAllByRole("listitem")
        .map((item) => /重大の\d/.exec(item.textContent)?.[0]),
    ).toEqual(["重大の1", "重大の2"])
  })

  it("空の群と 0 件のバッジは出さない", () => {
    const container = drawn(partOf([finding({ severity: "minor" })]))

    expect(groupNames(container)).toEqual(["軽微"])
    expect(within(container).queryByText("重大 1")).toBeNull()
    expect(within(container).queryByText("見送り 0")).toBeNull()
    expect(within(container).getByText("軽微 1")).toBeTruthy()
  })

  it("頭の件数のバッジと割合の帯の読み上げは項目と見送りの数に合う", () => {
    const container = drawn(
      partOf(
        [finding({}), finding({}), finding({ severity: "minor" })],
        [{ title: "架空の疑い", reason: "架空の理由" }],
      ),
    )

    expect(within(container).getByText("重大 2")).toBeTruthy()
    expect(within(container).getByText("軽微 1")).toBeTruthy()
    expect(within(container).getByText("見送り 1")).toBeTruthy()
    expect(
      within(container).getByRole("img", { name: "重大 2 件・軽微 1 件・見送り 1 件の割合" }),
    ).toBeTruthy()
  })

  it("扱いのバッジは未対応と直したの 2 値で、色の tone が違う", () => {
    const container = drawn(
      partOf([finding({ title: "架空の指摘A", state: "open" }), finding({ state: "fixed" })]),
    )

    expect(within(container).getByText("未対応").parentElement?.dataset["tone"]).toBe("neutral")
    expect(within(container).getByText("直した").parentElement?.dataset["tone"]).toBe("ok")
  })

  it("再現の無いカードに「再現」の見出しが出ず、再現のあるカードにだけ出る", () => {
    const without = drawn(partOf([finding({})]))
    expect(within(without).queryByText("再現")).toBeNull()

    const withRepro = drawn(partOf([finding({ reproduction: "$ 架空\n出力" })]))
    expect(within(withRepro).getByText("再現")).toBeTruthy()
  })

  it("場所が一覧にあるパスなら押せるボタンになり、無ければコードの字のまま出る", () => {
    stub = stubRepositoryFileLink(["架空/a.ts"], UNREADABLE_FILE_EXCERPT)
    const leaf = directLeafElement({
      part: partOf([finding({}), finding({ title: "要件の指摘", location: "要件 R-1" })]),
      value: PLAIN_LEAF_VALUE,
      imageSource: { kind: "none" },
    })
    const { container } = render(stub.wrap(<div data-report-region="section">{leaf}</div>))

    const buttons = container.querySelectorAll('[role="button"]')
    expect([...buttons].map((button) => button.textContent)).toEqual(["架空/a.ts:1"])
    expect(within(container).getByText("要件 R-1").tagName).toBe("CODE")
  })

  it("見送りは群の見出し「見送り」の下に「題 — 理由」の 1 行で出る", () => {
    const container = drawn(partOf([finding({})], [{ title: "架空の疑い", reason: "架空の理由" }]))
    const group = within(container).getByRole("group", { name: "見送り" })
    const [row] = within(group).getAllByRole("listitem")

    expect(within(group).getByText("見送り")).toBeTruthy()
    expect(row?.textContent).toBe("架空の疑い — 架空の理由")
  })

  it("重さの件数は頭のバッジだけが持ち、群の見出しとカードは件数もバッジも持たない", () => {
    const container = drawn(partOf([finding({}), finding({})]))
    const group = within(container).getByRole("group", { name: "重大" })

    expect(within(container).getByText("重大 2")).toBeTruthy()
    expect(within(group).getAllByText("重大")).toHaveLength(1)
    expect(within(group).queryByText(/件/)).toBeNull()
  })
})
