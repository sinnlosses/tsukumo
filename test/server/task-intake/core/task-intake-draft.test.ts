import { describe, expect, it } from "vitest"

import type { StructuredQuery } from "../../../../src/server/core/query/structured-query.ts"
import {
  type IntakeDraftMaterial,
  writeIntakeDraft,
} from "../../../../src/server/task-intake/core/task-intake-draft.ts"
import { expressionChoices } from "../../../../src/shared/character-pack/expression-choice.ts"

const MATERIAL: IntakeDraftMaterial = {
  request: "架空の依頼の文",
  persona: "架空の人格",
  expressions: expressionChoices(),
  workplaceName: "架空の作業先",
  sameWorkplace: true,
}

const ANSWER = {
  title: "架空の題",
  purpose: "架空の目的",
  difficulty: "sonnet",
  loopable: "Y",
  line: "架空の一言",
  expression: "default",
}

function start(answers: readonly unknown[]) {
  const requests: StructuredQuery[] = []
  const queue = [...answers]
  const ports = {
    now: () => 0,
    query: (request: StructuredQuery) => {
      requests.push(request)
      const answer = queue.shift()
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)
    },
  }
  return { ports, requests }
}

async function writtenWith(
  answer: Partial<typeof ANSWER>,
  material: Partial<IntakeDraftMaterial> = {},
): Promise<boolean> {
  const full = { ...ANSWER, ...answer }
  const { ports } = start([full, full])
  const result = await writeIntakeDraft(ports, { ...MATERIAL, ...material })
  return result.kind === "written"
}

describe("writeIntakeDraft", () => {
  it("検査を通った答えを原稿にする。モデルは sonnet で、依頼と人格を渡す", async () => {
    const { ports, requests } = start([ANSWER])

    const result = await writeIntakeDraft(ports, MATERIAL)

    expect(result).toEqual({
      kind: "written",
      draft: {
        title: "架空の題",
        purpose: "架空の目的",
        difficulty: "sonnet",
        loopable: "Y",
        reaction: { text: "架空の一言", expression: "default" },
      },
    })
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({ kind: "task-intake", model: "sonnet" })
    expect(requests[0]?.systemPrompt).toContain("架空の人格")
    expect(requests[0]?.prompt).toContain("架空の依頼の文")
  })

  it.each([
    { name: "題が半角 80 桁", answer: { title: "a".repeat(80) }, written: true },
    { name: "題が半角 81 桁", answer: { title: "a".repeat(81) }, written: false },
    { name: "題が全角 41 字", answer: { title: "あ".repeat(41) }, written: false },
    { name: "題に改行", answer: { title: "架空\n題" }, written: false },
    { name: "一言が 60 字", answer: { line: "あ".repeat(60) }, written: true },
    { name: "一言が 61 字", answer: { line: "あ".repeat(61) }, written: false },
    { name: "本文が空", answer: { purpose: " " }, written: false },
    { name: "本文に見出し", answer: { purpose: "架空\n## やること" }, written: false },
    { name: "本文に区切り", answer: { purpose: "架空\n---" }, written: false },
    { name: "本文に観点の行", answer: { purpose: "- 観点: 架空" }, written: false },
    { name: "知らない表情", answer: { expression: "架空の表情" }, written: false },
  ])("$name", async ({ answer, written }) => {
    expect(await writtenWith(answer)).toBe(written)
  })

  it.each([
    { sameWorkplace: false, line: "架空の作業先に入れたよ", written: true },
    { sameWorkplace: false, line: "入れたよ", written: false },
    { sameWorkplace: true, line: "架空の作業先に入れたよ", written: false },
  ])(
    "作業先の名前は違うときだけ一言に含む（同じ: $sameWorkplace・$line）",
    async ({ sameWorkplace, line, written }) => {
      expect(await writtenWith({ line }, { sameWorkplace })).toBe(written)
    },
  )

  it("2回とも失敗すれば not-written で、依頼の文もエラーも返さない", async () => {
    const failure = new Error("架空の依頼の文を含むエラー")
    const { ports, requests } = start([failure, failure])

    const result = await writeIntakeDraft(ports, MATERIAL)

    expect(result).toEqual({ kind: "failed", reason: "not-written" })
    expect(requests).toHaveLength(2)
  })
})
