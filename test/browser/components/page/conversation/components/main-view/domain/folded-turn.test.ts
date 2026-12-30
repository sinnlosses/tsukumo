import { describe, expect, it } from "vitest"

import { foldedTurnOf } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/folded-turn.ts"
import type {
  MainViewAction,
  MainViewStep,
  MainViewTurn,
} from "../../../../../../../../src/browser/domain/main-view/main-view-shape.ts"
import type { QuestionAnswer } from "../../../../../../../../src/shared/session-driver/question.ts"
import { regionsOfParts } from "../../../../../../../fixture/report-region.ts"
import { step, turn, turnBodyText } from "../../../../../../../fixture/turn.ts"

const NO_COUNTS = { figures: 0, images: 0, asides: 0 }

function reportStep(
  id: number,
  mark: MainViewStep["mark"],
  conclusion: readonly string[],
  parts: readonly { readonly id: string }[] = [],
): MainViewStep {
  return step({
    id,
    mark,
    origin: { kind: "tool-report", toolUseId: `架空-${String(id)}` },
    body: {
      ...textBody(),
      report: regionsOfParts([
        { id: "root", component: "Report", conclusion, children: ["s1"] },
        {
          id: "s1",
          component: "Section",
          heading: "架空の節",
          children: ["p1", ...parts.map((part) => part.id)],
        },
        { id: "p1", component: "Paragraph", text: "架空の段落。" },
        ...parts,
      ]),
    },
  })
}

function textBody(): Extract<MainViewStep["body"], { readonly kind: "text" }> {
  const body = turnBodyText("架空の本文")
  if (body.kind !== "text") throw new Error("本文が無い")
  return body
}

function questionStep(id: number, answers: readonly QuestionAnswer[]): MainViewStep {
  const action: MainViewAction = {
    kind: "question",
    toolUseId: `架空の質問-${String(id)}`,
    questions: answers.map((_answer, index) => ({
      header: `架空の題${String(index)}`,
      text: "架空の問い？",
      multiSelect: false,
      options: [],
    })),
    answers,
    briefs: [],
    imageSizes: [],
    unshelvedImages: [],
  }
  return step({ id, actions: [action] })
}

function conclusionOf(target: MainViewTurn): unknown {
  return foldedTurnOf(target).conclusion
}

describe("foldedTurnOf の依頼", () => {
  it("依頼の行を全部つなぐ", () => {
    expect(
      foldedTurnOf({
        ...turn([]),
        request: { text: "\n1行目\n2行目\n", images: [], documents: [] },
      }).request,
    ).toBe("1行目\n2行目")
  })

  it("依頼より前の記録は「（依頼なし）」", () => {
    const { request: _request, ...preRequest } = turn([])
    expect(foldedTurnOf(preRequest).request).toBe("（依頼なし）")
  })

  it("字の無い依頼は「（添付だけの依頼）」", () => {
    expect(
      foldedTurnOf({ ...turn([]), request: { text: " \n", images: [], documents: [] } }).request,
    ).toBe("（添付だけの依頼）")
  })
})

describe("foldedTurnOf の結論", () => {
  it("失敗は、レポートがあっても理由の1文", () => {
    expect(
      conclusionOf({
        ...turn([reportStep(0, "final", ["架空の結論。"])]),
        failure: { kind: "failed", failure: { kind: "api-error", error: "rate_limit" } },
      }),
    ).toEqual({ kind: "failed", text: "利用上限に達した" })
  })

  it("中断は、最後の中間レポートの要点", () => {
    expect(
      conclusionOf({
        ...turn([
          reportStep(0, "interim-folded", ["古い要点。"]),
          reportStep(1, "interim-kept", ["新しい要点。", "続きの文。"]),
        ]),
        failure: { kind: "interrupted" },
      }),
    ).toEqual({ kind: "interrupted", text: "新しい要点。" })
  })

  it("中間レポートの無い中断は、要点が空", () => {
    expect(conclusionOf({ ...turn([]), failure: { kind: "interrupted" } })).toEqual({
      kind: "interrupted",
      text: "",
    })
  })

  it("最終レポートは、記法を外した結論の1文目", () => {
    expect(
      conclusionOf(turn([reportStep(0, "final", ["`架空.ts` を**直した**。", "続きの文。"])])),
    ).toEqual({ kind: "text", text: "架空.ts を直した。" })
  })

  it("レポートが無ければ、最後の本文の先頭行を切らずに出す", () => {
    const long = "架空の長い先頭行".repeat(10)
    expect(
      conclusionOf(
        turn([
          step({ id: 0, origin: { kind: "detail", position: 0 }, body: turnBodyText("前の本文") }),
          step({
            id: 1,
            mark: "final",
            origin: { kind: "detail", position: 1 },
            body: turnBodyText(`\n## ${long}\n\n続き`),
          }),
        ]),
      ),
    ).toEqual({ kind: "text", text: long })
  })

  it("質問に答えただけなら、選んだ案の名前か書いた字", () => {
    expect(
      conclusionOf(turn([questionStep(0, [{ kind: "chosen", labels: ["案A", "案B"] }])])),
    ).toEqual({ kind: "answered", text: "案A、案B" })
  })

  it("2問以上は、最初の答えに「ほか n問」を足す", () => {
    expect(
      conclusionOf(
        turn([
          questionStep(0, [{ kind: "chosen", labels: ["案A"] }, { kind: "entrusted" }]),
          questionStep(1, [{ kind: "chosen", labels: ["案C"] }]),
        ]),
      ),
    ).toEqual({ kind: "answered", text: "案A ほか 2問" })
  })

  it("本文も回答も無ければ none", () => {
    expect(conclusionOf(turn([]))).toEqual({ kind: "none" })
    expect(conclusionOf(turn([questionStep(0, [{ kind: "chosen", labels: [] }])]))).toEqual({
      kind: "none",
    })
  })
})

describe("foldedTurnOf の件数", () => {
  it("図・表と画像を分けて数え、画像を図に数えない", () => {
    const parts = [
      { id: "g1", component: "Mermaid", title: "架空の図", source: "flowchart TD\n  A --> B" },
      {
        id: "t1",
        component: "Table",
        title: "架空の表",
        columns: ["架空の列", "架空の数"],
        rows: [["架空の値", "1"]],
      },
      { id: "i1", component: "Picture", path: "架空/a.png", caption: "架空の画像" },
    ]
    expect(foldedTurnOf(turn([reportStep(0, "final", ["結論。"], parts)])).counts).toEqual({
      figures: 2,
      images: 1,
      asides: 0,
    })
  })

  it("中間レポートの図は数えない", () => {
    const parts = [
      { id: "g1", component: "Mermaid", title: "架空の図", source: "flowchart TD\n  A --> B" },
    ]
    expect(foldedTurnOf(turn([reportStep(0, "interim-kept", ["要点。"], parts)])).counts).toEqual(
      NO_COUNTS,
    )
  })

  it("補足を数える", () => {
    const aside = { text: "架空の補足", answer: { kind: "waiting" } } as const
    expect(foldedTurnOf(turn([step({ id: 0, asides: [aside, aside] })])).counts).toEqual({
      ...NO_COUNTS,
      asides: 2,
    })
  })
})
