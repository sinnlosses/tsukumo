import { readdirSync, readFileSync } from "node:fs"
import { fileURLToPath, URL as NodeURL } from "node:url"

import { cleanup, render } from "@testing-library/react"
import { createElement } from "react"
import { afterEach, describe, expect, expectTypeOf, it } from "vitest"

import {
  REPORT_DRAWN_MARK_NAMES,
  REPORT_NOTATION_NAMES,
  REPORT_NOTE_KINDS,
} from "../../../../../src/browser/domain/report/report-notation.ts"
import { NotationBlock } from "../../../../../src/browser/features/report/renderer/notation.tsx"
import { REPORT_NOTATION_PROMPT } from "../../../../../src/server/report/core/prompt/report-notation.ts"
import { REPORT_MERMAID_KINDS } from "../../../../../src/shared/report/report-block-diagram.ts"

afterEach(() => {
  cleanup()
})

// この規約はレンダラが描けるものの一覧でもある（docs/architecture/display.md「表示」）。文面だけが先に
// 進んで「勧めた記法が描かれない」が起きないよう、名乗った要素と class を両側に突き合わせる。

/**
 * tsukumo が配る mermaid（package.json で 12.0.0 に固定）で実際に描けることを目視で確かめた種類
 * （11.15.0 と 12.0.0 の両方で確かめた。docs/architecture/display.md「表示」）。`mermaid` の塊の説明が勧めてよいのはこの並びだけで、増やすときは
 * 先にメインビューへ出して描けることを確かめる。
 */
type DrawnMermaidKinds = readonly ["sequenceDiagram", "stateDiagram-v2"]

const namedTags = [...REPORT_NOTATION_PROMPT.matchAll(/<([a-z]+)[\s>]/g)].flatMap(
  ([, tag]) => tag ?? [],
)
const namedClasses = [...REPORT_NOTATION_PROMPT.matchAll(/class="([^"]+)"/g)].flatMap(
  ([, names]) => names?.split(" ") ?? [],
)

// 見た目はレポートの記法を描く機能の CSS（`markdown/renderer/report-notation.module.css` と `report-notation-*.css`）にある。
// テストの中では class 名が CSS に書いた綴りのまま届く（`classNameStrategy: "non-scoped"`）ので、
// 部品が付け直した名前をそれらのファイルの選択子とそのまま突き合わせられる。
const STYLE_SHEET_DIRECTORY = fileURLToPath(
  new NodeURL("../../../../../src/browser/features/report/renderer/", import.meta.url),
)
const STYLE_SHEET_FILES = [
  "report-notation.module.css",
  ...readdirSync(STYLE_SHEET_DIRECTORY).filter(
    (file) => file.startsWith("report-notation-") && file.endsWith(".css"),
  ),
]
const STYLE_SHEET_SOURCE = STYLE_SHEET_FILES.map((file) =>
  readFileSync(`${STYLE_SHEET_DIRECTORY}${file}`, "utf8"),
).join("\n")

describe("REPORT_NOTATION_PROMPT", () => {
  it("見た目の CSS は入口1つと部品20を読んでいる", () => {
    expect(STYLE_SHEET_FILES).toHaveLength(21)
  })

  it("HTML の要素も class も名乗らない（書かせるのは Markdown と塊だけ）", () => {
    expect(namedTags).toEqual([])
    expect(namedClasses).toEqual([])
  })

  it("語彙（src/browser/domain/report/report-notation.ts）の印はどれも部品で解決され、CSS まで届く", () => {
    // 塊から組む印も、塊にする前の記録ではモデルが書いていたので、描く側は同じに解決する。
    expect(REPORT_NOTATION_NAMES.length).toBeGreaterThan(0)

    for (const name of REPORT_NOTATION_NAMES) {
      const { container } = render(createElement(NotationBlock, { className: name }, "中身"))
      const element = container.firstElementChild

      expect(element?.className).not.toBe(name)
      for (const resolved of element?.className.split(" ") ?? []) {
        expect(STYLE_SHEET_SOURCE).toContain(`.${resolved}`)
      }
    }
  })

  it("tsukumo が組む印（検証結果の部品）は文面に載せず、部品で解決され、CSS まで届く", () => {
    for (const name of REPORT_DRAWN_MARK_NAMES) {
      expect(REPORT_NOTATION_PROMPT).not.toContain(`class="${name}"`)

      const { container } = render(createElement(NotationBlock, { className: name }, "中身"))
      const resolved = container.firstElementChild?.className ?? name

      expect(resolved).not.toBe(name)
      expect(STYLE_SHEET_SOURCE).toContain(`.${resolved}`)
    }
  })

  it("note の6種は、どれも部品がラベルを出し、その先に見た目が付いている", () => {
    // 部品（ラベルの文字）→ CSS の鎖を6種ぶん見る。種別の文字を
    // 出すのは tsukumo 側（docs/architecture/screen-design/principle-and-type.md「意味を固定した色は誰が来ても変わらず、
    // 文字と対でだけ増やす」）なので、印だけ足してラベルを足し忘れる
    // と、素の note と同じ「何の塊か読み取れない」状態に戻る。種別の並びは
    // `REPORT_NOTE_KINDS` が正典（並びの理由もそこにある）。
    for (const [name, label] of REPORT_NOTE_KINDS) {
      const { container } = render(
        createElement(NotationBlock, { className: `note ${name}` }, "架空の本文。"),
      )
      const element = container.firstElementChild

      expect(element?.textContent).toBe(`${label}架空の本文。`)
      for (const resolved of element?.className.split(" ") ?? []) {
        expect(STYLE_SHEET_SOURCE).toContain(`.${resolved}`)
      }
    }
  })

  it("レポートは日本語で書くと決める", () => {
    // 読んだコードや英語の文面に引きずられて本文が英語で出たことがある
    // （docs/architecture/display/notation-per-host.md「レポートは必ず日本語で書かせる」）。
    expect(REPORT_NOTATION_PROMPT).toContain("レポートは必ず日本語で書く")
  })

  it("勧める mermaid の種類は、描けることを確かめたものだけ", () => {
    expectTypeOf(REPORT_MERMAID_KINDS).toEqualTypeOf<DrawnMermaidKinds>()
  })

  it("段落ごとの太字は1か所までで、文面が書き手に求める「1段落に1か所まで」を文面自身が守る", () => {
    // 数える範囲は文面の「地が付く」範囲（地の文だけ。表・箇条書き・塊の中は除く）と同じ。
    const paragraphs = REPORT_NOTATION_PROMPT.replace(/```[\s\S]*?```/g, "")
      .replace(/`[^`\n]*`/g, "")
      .replace(/^( *)(?:\d+\.|[-*]) .*(?:\n\1 +\S.*)*/gm, "")
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("|"))
      .join("\n")
      .split(/\n\s*\n/)

    for (const paragraph of paragraphs) {
      const bolds = paragraph.match(/\*\*[^*]+\*\*/g) ?? []
      expect(
        bolds.length,
        `太字が ${bolds.length} か所ある段落がある（1か所まで）: ${paragraph.slice(0, 40)}…`,
      ).toBeLessThanOrEqual(1)
    }
  })

  it("条 9 に少ない部品7種の名前がある", () => {
    for (const name of [
      "Timeline",
      "Mermaid",
      "Matrix",
      "Plot",
      "ChartGrid",
      "Quote",
      "ParameterSlider",
    ]) {
      expect(REPORT_NOTATION_PROMPT).toContain(`\`${name}\``)
    }
  })

  it("文面の字数は上限以下に収まり、条を足すと落ちる", () => {
    const limit = 2030
    const length = REPORT_NOTATION_PROMPT.length

    expect(
      length,
      `REPORT_NOTATION_PROMPT は今 ${length} 字で、上限 ${limit} 字を超えた。条を足したら他の条を削るか、上限を意図して上げる`,
    ).toBeLessThanOrEqual(limit)
  })
})
