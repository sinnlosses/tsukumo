import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import type { LeafValue } from "../../../../../src/browser/domain/report/report-leaf-value.ts"
import {
  LeafFold,
  FoldedLeafFrame,
} from "../../../../../src/browser/features/report/leaf/report-leaf-frame.tsx"
import {
  leafFrameClassNames,
  loadMarkdown,
} from "../../../../../src/browser/features/report/markdown.tsx"
import { firstFold } from "../../../../fixture/report-fold.ts"

const CAPTION_SELECTOR = `.${leafFrameClassNames.caption}`

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

type FrameValue = Pick<LeafValue, "captionNumber" | "gutterNotes">

const NO_CAPTION: FrameValue["captionNumber"] = { kind: "none" }

function frame(value: FrameValue, title: string, fold = "") {
  return render(
    <div data-report-region="section">
      <FoldedLeafFrame value={value} title={title} fit={false} fold={fold} swap={false}>
        <p>架空の本体</p>
      </FoldedLeafFrame>
    </div>,
  )
}

describe("FoldedLeafFrame", () => {
  it("番号も欄外注も無い内容部品は、本体だけを欄の直接の子に返す", () => {
    const { container } = frame({ captionNumber: NO_CAPTION, gutterNotes: [] }, "架空の題")

    const region = container.querySelector("[data-report-region]")
    expect([...(region?.children ?? [])].map((child) => child.tagName)).toEqual(["P"])
  })

  it("図の題は本体の下に、番号をテキストノードで出す", () => {
    const { container } = frame(
      { captionNumber: { kind: "figure", ordinal: 3 }, gutterNotes: [] },
      "架空の題",
    )

    const wrapper = container.querySelector("[data-report-region] > div")
    const caption = wrapper?.querySelector(CAPTION_SELECTOR)
    expect(wrapper?.lastElementChild).toBe(caption)
    expect(caption?.firstElementChild?.firstChild?.nodeType).toBe(Node.TEXT_NODE)
    expect(caption?.textContent).toBe("図3 架空の題")
  })

  it("表の題は本体の上に出し、題の字が空なら番号だけを出す", () => {
    const { container } = frame(
      { captionNumber: { kind: "table", ordinal: 1 }, gutterNotes: [] },
      "",
    )

    const wrapper = container.querySelector("[data-report-region] > div")
    const caption = wrapper?.querySelector(CAPTION_SELECTOR)
    expect(wrapper?.firstElementChild).toBe(caption)
    expect(caption?.children).toHaveLength(1)
    expect(caption?.textContent).toBe("表1")
  })

  it("題の行の右端の子は表の題の中に置き、欄が無い題は子を足さず1つの div のまま", () => {
    const value: FrameValue = {
      captionNumber: { kind: "table", ordinal: 1 },
      gutterNotes: [],
    }
    const { container } = render(
      <div data-report-region="section">
        <FoldedLeafFrame
          value={value}
          title="架空の題"
          fit={false}
          fold=""
          swap={false}
          captionAside={<button type="button">架空のバッジ</button>}
        >
          <p>架空の本体</p>
        </FoldedLeafFrame>
      </div>,
    )

    const caption = container.querySelector(CAPTION_SELECTOR)
    expect(caption?.lastElementChild?.tagName).toBe("BUTTON")
    expect(caption?.textContent).toBe("表1 架空の題架空のバッジ")
    cleanup()

    const plain = frame(value, "架空の題")
    const plainCaption = plain.container.querySelector(CAPTION_SELECTOR)
    expect(plainCaption?.children).toHaveLength(2)
    expect(plainCaption?.querySelector("span > span")).toBeNull()
  })

  it("番号つきの外枠は題の行を名前にした figure で、題の行の右端の子の字は名前に入らない", () => {
    const value: FrameValue = { captionNumber: { kind: "table", ordinal: 2 }, gutterNotes: [] }
    const plain = frame(value, "架空の題")
    expect(plain.getByRole("figure", { name: "表2 架空の題" }).textContent).toContain("架空の本体")
    cleanup()

    const withAside = render(
      <div data-report-region="section">
        <FoldedLeafFrame
          value={value}
          title="架空の題"
          fit={false}
          fold=""
          swap={false}
          captionAside={<button type="button">架空のバッジ</button>}
        >
          <p>架空の本体</p>
        </FoldedLeafFrame>
      </div>,
    )
    expect(withAside.getByRole("figure", { name: "表2 架空の題" })).toBeDefined()
  })

  it("欄外注は欄外注の列の外枠に、ラベルと字をテキストとして出し、本体と並べる", () => {
    const { container } = frame(
      {
        captionNumber: NO_CAPTION,
        gutterNotes: [
          { label: "メモ", text: "架空の欄外注" },
          { label: "", text: "ラベルの無い欄外注" },
        ],
      },
      "",
    )

    const outer = container.querySelector("[data-report-region] > div")
    const gutter = outer?.querySelector(`.${leafFrameClassNames.gutter}`)
    expect(outer?.firstElementChild?.tagName).toBe("P")
    expect(gutter?.parentElement).toBe(outer)
    expect([...(gutter?.querySelectorAll("aside") ?? [])].map((note) => note.textContent)).toEqual([
      "メモ架空の欄外注",
      "ラベルの無い欄外注",
    ])
  })

  it("題と欄外注の字の inline code は code 要素で描く", () => {
    const { container } = frame(
      {
        captionNumber: { kind: "figure", ordinal: 1 },
        gutterNotes: [{ label: "", text: "架空の欄外注 `b.ts`" }],
      },
      "架空の `a.ts` の題",
    )

    expect(container.querySelector(`${CAPTION_SELECTOR} code`)?.textContent).toBe("a.ts")
    expect(container.querySelector("aside code")?.textContent).toBe("b.ts")
  })

  it("fold があれば題つきの外枠を畳みに入れ、欄外注の列は畳みの外に置く", () => {
    const { container } = frame(
      {
        captionNumber: { kind: "table", ordinal: 1 },
        gutterNotes: [{ label: "", text: "架空の欄外注" }],
      },
      "架空の題",
      "架空の畳み",
    )

    const outer = container.querySelector("[data-report-region] > div")
    const { trigger, content } = firstFold(outer?.firstElementChild ?? document)
    expect(trigger?.textContent).toBe("架空の畳み")
    expect(content?.querySelector(CAPTION_SELECTOR)).not.toBeNull()
    expect(outer?.lastElementChild?.classList.contains(leafFrameClassNames.gutter)).toBe(true)
  })

  it("題と欄外注の両方があれば、題つきの外枠を欄外注の外枠が外から囲む", () => {
    const { container } = frame(
      {
        captionNumber: { kind: "figure", ordinal: 2 },
        gutterNotes: [{ label: "", text: "架空の欄外注" }],
      },
      "架空の題",
    )

    const outer = container.querySelector("[data-report-region] > div")
    expect(outer?.children).toHaveLength(2)
    expect(outer?.firstElementChild?.querySelector(CAPTION_SELECTOR)).not.toBeNull()
    expect(outer?.lastElementChild?.classList.contains(leafFrameClassNames.gutter)).toBe(true)
  })
})

describe("LeafFold", () => {
  function fold(props: { readonly fold: string; readonly empty: boolean }) {
    return render(
      <div data-report-region="section">
        <LeafFold fold={props.fold} empty={props.empty}>
          <p>架空の本体</p>
        </LeafFold>
      </div>,
    )
  }

  it("fold が空なら本体をそのまま返す", () => {
    const { container } = fold({ fold: " ", empty: false })

    expect(
      [...(container.querySelector("[data-report-region]")?.children ?? [])].map(
        (child) => child.tagName,
      ),
    ).toEqual(["P"])
  })

  it("本体が空なら畳まない", () => {
    const { container } = fold({ fold: "架空の題", empty: true })

    expect(firstFold(container).trigger).toBeUndefined()
  })

  it("fold があれば畳みで包み、見出しの字は行内の印を素の字に畳む", () => {
    const { container } = fold({ fold: "架空の根拠 {{1 → 2}}", empty: false })

    const { trigger, content } = firstFold(container)
    expect(trigger?.textContent).toBe("架空の根拠 1 → 2")
    expect(content?.querySelector("p")).not.toBeNull()
  })
})
