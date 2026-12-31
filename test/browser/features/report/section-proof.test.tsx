import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { reportExport } from "../../../../src/browser/features/report/report-export-copy.ts"
import { Report } from "../../../../src/browser/features/report/report.tsx"
import { regionsOfInput } from "../../../fixture/report-region.ts"

afterEach(() => {
  cleanup()
})

const NO_CLASS_NAMES = { className: "", revealClassName: "", blockClassName: "" }

const PROOF_CHECK = {
  status: "ng",
  label: "架空の検証",
  figure: "",
  command: "",
  detail: "",
  howToVerify: "",
}

function partsWith(root: Readonly<Record<string, unknown>>) {
  return [
    {
      id: "root",
      component: "Report",
      conclusion: ["架空の結論。"],
      children: ["s1", "s2"],
      ...root,
    },
    { id: "s1", component: "Section", heading: "架空の一", children: ["p1"] },
    { id: "p1", component: "Markdown", markdown: "架空の一の段落。" },
    { id: "s2", component: "Section", heading: "架空の二", children: ["p2"] },
    { id: "p2", component: "Markdown", markdown: "架空の二の段落。" },
  ]
}

function renderParts(components: readonly Readonly<Record<string, unknown>>[]): HTMLElement {
  const body = regionsOfInput({ components: [...components] })
  return render(<Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={body} />).container
}

function renderProof(root: Readonly<Record<string, unknown>>): HTMLElement {
  return renderParts(partsWith(root))
}

function slidePartsWith(root: Readonly<Record<string, unknown>>) {
  const [report] = partsWith(root)
  return [
    report ?? {},
    ...["s1", "s2"].flatMap((id) => [
      { id, component: "Slide", heading: `架空の${id}`, text: `${id}-text` },
      { id: `${id}-text`, component: "Paragraph", text: "架空の段落。" },
    ]),
  ]
}

const BOUND_CHECKS = [
  { ...PROOF_CHECK, status: "ok", label: "架空の結びなし", supports: [] },
  { ...PROOF_CHECK, status: "unobserved", label: "架空の未確認", supports: ["s2"] },
  { ...PROOF_CHECK, label: "架空の失敗", supports: ["s1"] },
  { ...PROOF_CHECK, status: "ok", label: "架空の通過", supports: ["s1"] },
]

const linkOf = (container: HTMLElement, text: string): HTMLAnchorElement | undefined =>
  [...container.querySelectorAll("a")].find((link) => link.textContent === text)

describe("件数の行から該当の行への移動", () => {
  it("未確認の件数を押すと該当の行が画面に入り、location.hash は変わらない", () => {
    const container = renderParts(slidePartsWith({ checks: BOUND_CHECKS }))
    const link = linkOf(container, "未確認 1/4 ↓")
    const target = container.querySelector(`[id="${link?.getAttribute("href")?.slice(1) ?? ""}"]`)
    if (link === undefined || !(target instanceof HTMLElement)) throw new Error("行き先が無い")
    const scrolled = vi.fn<(options?: ScrollIntoViewOptions | boolean) => void>()
    target.scrollIntoView = scrolled
    const before = window.location.hash

    fireEvent.click(link)

    expect(target.textContent).toContain("架空の未確認")
    expect(scrolled).toHaveBeenCalledWith({ block: "start" })
    expect(window.location.hash).toBe(before)
  })

  it("同じやり取りにレポートが2件並んでも、押したレポートの行へ移る", () => {
    const body = regionsOfInput({ components: slidePartsWith({ checks: BOUND_CHECKS }) })
    const { container } = render(
      <>
        <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={body} />
        <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={body} />
      </>,
    )
    const [first, second] = [...container.children]
    if (!(first instanceof HTMLElement) || !(second instanceof HTMLElement)) {
      throw new Error("レポートが2件無い")
    }
    const hrefOf = (report: HTMLElement): string =>
      linkOf(report, "未確認 1/4 ↓")?.getAttribute("href")?.slice(1) ?? ""

    const target = document.getElementById(hrefOf(second))

    expect(hrefOf(second)).not.toBe(hrefOf(first))
    expect(second.contains(target)).toBe(true)
    expect(target?.textContent).toContain("架空の未確認")
  })

  it("結んだ件数は、スライドなら「スライドに」、節なら「本文に」で添える", () => {
    const slides = renderParts(slidePartsWith({ checks: BOUND_CHECKS }))
    expect(linkOf(slides, "スライドに 3 ↓")).toBeDefined()
    cleanup()

    const sections = renderProof({ checks: BOUND_CHECKS })
    expect(linkOf(sections, "本文に 3 ↓")).toBeDefined()
  })

  it("supports の無いレポートの件数の行にリンクは無い", () => {
    const container = renderProof({ checks: [PROOF_CHECK] })

    expect(container.textContent).toContain("失敗 1/1")
    expect(container.querySelectorAll("a")).toHaveLength(0)
  })

  it("書き出した HTML では件数の行が字だけになる", () => {
    const container = renderParts(slidePartsWith({ checks: BOUND_CHECKS }))
    const root = container.firstElementChild
    if (root === null) throw new Error("レポートの根が無い")

    const copy = new DOMParser().parseFromString(reportExport(root).html, "text/html")

    expect(copy.querySelectorAll('a[href^="#report-proof"]')).toHaveLength(0)
    expect(copy.body.textContent).toContain("未確認 1/4")
    expect(copy.body.textContent).toContain("スライドに 3")
    expect(copy.body.textContent).not.toContain("↓")
  })
})

describe("節の末尾の印とやっていないことの欄", () => {
  it("検証の行が結ばれた節の末尾に印が出て、結ばれていない節には出ない", () => {
    const container = renderProof({ checks: [{ ...PROOF_CHECK, supports: ["s1"] }] })

    const sections = [...container.querySelectorAll("[data-report-section]")]
    expect(sections).toHaveLength(2)
    expect(sections[0]?.textContent).toContain("✕ 失敗")
    expect(sections[1]?.querySelector("[data-proof]")).toBeNull()
  })

  it("節に結んだ行は4状態とも中身が画面に1回だけ出る", () => {
    const container = renderProof({
      checks: [
        { ...PROOF_CHECK, status: "ok", label: "架空の通過", figure: "3 件", supports: ["s1"] },
        { ...PROOF_CHECK, label: "架空の失敗", detail: "架空の理由甲", supports: ["s1", "s2"] },
        {
          ...PROOF_CHECK,
          status: "unobserved",
          label: "架空の未確認",
          detail: "架空の理由乙",
          howToVerify: "架空の手順",
          supports: ["s2"],
        },
        { ...PROOF_CHECK, status: "blocked", label: "架空の止まり", supports: ["s2"] },
      ],
    })

    const text = container.textContent ?? ""
    const parts = [
      "架空の通過",
      "3 件",
      "架空の失敗",
      "架空の理由甲",
      "架空の未確認",
      "架空の理由乙",
      "架空の手順",
      "架空の止まり",
    ]
    expect(parts.map((part) => text.split(part).length - 1)).toEqual(parts.map(() => 1))
  })

  it("supports を持たないレポートの節に印は出ない", () => {
    const container = renderProof({ checks: [PROOF_CHECK] })

    for (const section of container.querySelectorAll("[data-report-section]")) {
      expect(section.querySelector("[data-proof]")).toBeNull()
    }
  })

  it("notDone は空で「無い」、中身ありで一覧、省くと欄が無い", () => {
    const empty = renderProof({ notDone: [] })
    expect(empty.querySelector('[data-report-region="not-done"]')?.textContent).toContain("無い")
    cleanup()

    const listed = renderProof({ notDone: ["架空の見送り一", "架空の見送り二"] })
    const region = listed.querySelector('[data-report-region="not-done"]')
    expect(region?.querySelectorAll("li")).toHaveLength(2)
    expect(region?.textContent).toContain("やっていないこと")
    cleanup()

    const omitted = renderProof({})
    expect(omitted.querySelector('[data-report-region="not-done"]')).toBeNull()
  })

  it("やっていないことの欄は節のあと・お願いの前に置かれる", () => {
    const container = renderProof({ notDone: ["架空の見送り"], favor: "架空のお願い。" })

    const order = [...container.querySelectorAll("[data-report-region]")].map((el) =>
      el.getAttribute("data-report-region"),
    )
    expect(order.indexOf("not-done")).toBeGreaterThan(order.lastIndexOf("section"))
    expect(order.indexOf("not-done")).toBeLessThan(order.indexOf("favor"))
  })
})
