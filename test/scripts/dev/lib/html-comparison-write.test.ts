import { describe, expect, test } from "vitest"

import {
  extractHtml,
  judgeReport,
  parseTopics,
  reportSystemPrompt,
  sessionIndexFor,
  writerRequest,
} from "../../../../scripts/dev/lib/html-comparison-write.ts"
import {
  REPORT_FIELD_DESCRIPTIONS,
  reportFigureDescription,
} from "../../../../src/server/report/core/prompt/report-tool.ts"

const report = {
  id: "root",
  component: "Report",
  conclusion: ["架空の結論。"],
  sessionRemaining: "",
  turnTitle: "架空の題",
  closing: { text: "架空の締め。", expression: "default" },
  waitingLine: { text: "架空の待ちの一言。", expression: "default" },
  children: ["s1"],
}
const section = { id: "s1", component: "Section", heading: "架空のセクション", children: ["p1"] }
const paragraph = { id: "p1", component: "Paragraph", text: "架空の地の文" }

function listOf(root: object): string {
  return JSON.stringify([root, section, paragraph])
}

describe("judgeReport", () => {
  test("形・構造・省けない欄・記法の条を満たす一覧は通る", () => {
    const judged = judgeReport(listOf(report), new Set())

    expect(judged.kind).toBe("accepted")
  })

  test("JSON の配列でない出力は引数の検査で落ち、フェーズを使い切っていても落ちる", () => {
    const judged = judgeReport("配列ではない", new Set(["structure", "violation"]))

    expect(judged).toMatchObject({ kind: "rejected", stage: "schema" })
  })

  test("参照されない部品は構造で1回だけ差し戻し、使い切ったあとは通す", () => {
    const orphan = { id: "p2", component: "Paragraph", text: "架空の離れた文" }
    const text = JSON.stringify([report, section, paragraph, orphan])

    expect(judgeReport(text, new Set())).toMatchObject({
      kind: "rejected",
      stage: "structure",
      spent: new Set(["structure"]),
    })
    expect(judgeReport(text, new Set(["structure"])).kind).toBe("accepted")
  })

  test("締めのセリフを欠いた一覧は省けない欄で差し戻す", () => {
    const { closing: _closing, ...withoutClosing } = report

    expect(judgeReport(listOf(withoutClosing), new Set())).toMatchObject({
      kind: "rejected",
      stage: "required",
      codes: ["missing-closing"],
    })
  })

  test("待ちの一言を欠いた一覧は省けない欄で差し戻し、1回きりの段を使わない", () => {
    const { waitingLine: _waitingLine, ...withoutWaitingLine } = report

    expect(judgeReport(listOf(withoutWaitingLine), new Set())).toMatchObject({
      kind: "rejected",
      stage: "required",
      codes: ["missing-waitingLine"],
      spent: new Set(),
    })
  })

  test("作業を終えたタスクの報告は残りの作業を省けるが、止めた報告は省けない", () => {
    const { sessionRemaining: _sessionRemaining, ...withoutRemaining } = report
    const withTask = (outcome: string) => ({
      ...withoutRemaining,
      task: { id: "T-1", name: "架空の作業", outcome },
    })

    expect(judgeReport(listOf(withTask("finished")), new Set()).kind).toBe("accepted")
    expect(judgeReport(listOf(withTask("stopped")), new Set())).toMatchObject({
      kind: "rejected",
      stage: "required",
      codes: ["missing-sessionRemaining"],
    })
  })

  test("締めのセリフに欄の名前を書いた一覧は記法の条で差し戻す", () => {
    const naming = {
      ...report,
      closing: { text: "sessionRemaining は空。", expression: "default" },
    }

    expect(judgeReport(listOf(naming), new Set())).toMatchObject({
      kind: "rejected",
      stage: "violation",
      codes: ["field-name-in-speech"],
    })
  })

  test("省けない欄の差し戻しのあとも記法の条は1回差し戻し、渡し回した段で2回目を通す", () => {
    const { waitingLine: _waitingLine, ...withoutWaitingLine } = report
    const naming = { text: "sessionRemaining は空。", expression: "default" }
    const missing = judgeReport(listOf({ ...withoutWaitingLine, closing: naming }), new Set())
    expect(missing).toMatchObject({ kind: "rejected", stage: "required" })
    const afterMissing = missing.kind === "rejected" ? missing.spent : new Set<never>()

    const named = judgeReport(listOf({ ...report, closing: naming }), afterMissing)
    expect(named).toMatchObject({ kind: "rejected", stage: "violation" })
    const afterNamed = named.kind === "rejected" ? named.spent : new Set<never>()

    expect(judgeReport(listOf({ ...report, closing: naming }), afterNamed).kind).toBe("accepted")
  })
})

test("reportSystemPrompt は本番の入力の形の欄の説明と主役の説明を渡し、本番が受けない部品を載せない", () => {
  const prompt = reportSystemPrompt()

  expect(prompt).toContain(JSON.stringify(reportFigureDescription("chart")))
  expect(prompt).toContain(JSON.stringify(REPORT_FIELD_DESCRIPTIONS.sessionRemaining))
  expect(prompt).not.toContain('"const":"Row"')
})

describe("parseTopics", () => {
  const topic = { id: "a", request: "架空の依頼", facts: "架空の材料" }

  test("id が重なる題材は投げる", () => {
    expect(() => parseTopics([topic, topic])).toThrow("重なっている")
  })

  test("タスクの終わり方が本番の列挙に無い題材は投げる", () => {
    expect(() => parseTopics([{ ...topic, task: { id: "T-1", outcome: "done" } }])).toThrow(
      "outcome",
    )
  })
})

describe("writerRequest", () => {
  const topic = { id: "a", request: "架空の依頼", facts: "架空の材料" }

  test("タスクの作業の題材は、タスクの ID と終わり方を言う", () => {
    expect(writerRequest({ ...topic, task: { id: "T-9", outcome: "stopped" } })).toContain(
      "この依頼はタスク T-9 の作業で、終わり方は stopped。",
    )
  })

  test("タスクの欄の無い題材は、タスクの作業でないと言う", () => {
    expect(writerRequest(topic)).toContain("この依頼はタスクの作業ではない（タスクの ID は無い）。")
  })
})

test("extractHtml はコードフェンスと前後の説明を落とす", () => {
  expect(extractHtml("前置き\n```html\n<!doctype html><html><body>x</body></html>\n```")).toBe(
    "<!doctype html><html><body>x</body></html>",
  )
})

test("sessionIndexFor は場面の並びだけを差し替え、ほかの欄を残す", () => {
  expect(sessionIndexFor({ opening: [1], turns: ["old"] }, ["a", "b"])).toEqual({
    opening: [1],
    turns: ["a", "b"],
  })
})
