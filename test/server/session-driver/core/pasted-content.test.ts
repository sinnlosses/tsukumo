import { describe, expect, it } from "vitest"

import {
  pastedPromptText,
  withoutPastedContent,
} from "../../../../src/server/session-driver/core/pasted-content.ts"
import { promptOpeningEvent } from "../../../../src/server/session-driver/core/prompt-opening-event.ts"

/** 並びの順に id を返す（尽きたら例外）。 */
function idsOf(...ids: readonly string[]): () => string {
  const rest = ids.values()
  return () => {
    const next = rest.next()
    if (next.done === true) {
      throw new Error("架空の id が尽きた")
    }
    return next.value
  }
}

function wrapped(id: string, body: string, closingId: string = id): string {
  return `<pasted_content id="${id}">\n${body}\n</pasted_content id="${closingId}">`
}

describe("withoutPastedContent", () => {
  it("文の途中の包みは、包みで足した改行ごと外す", () => {
    const text = `架空の前\n${wrapped("0a1b", "架空の1行目\n架空の2行目")}\n架空の後`

    expect(withoutPastedContent(text)).toBe("架空の前架空の1行目\n架空の2行目架空の後")
  })

  it("先頭の包みは、前の改行が欠けていても外す", () => {
    const text = `${wrapped("0a1b", "架空の1行目\n架空の2行目")}\n架空の後`

    expect(withoutPastedContent(text)).toBe("架空の1行目\n架空の2行目架空の後")
  })

  it("末尾の包みは、後ろの改行が欠けていても外す", () => {
    const text = `架空の前\n${wrapped("0a1b", "架空の1行目\n架空の2行目")}`

    expect(withoutPastedContent(text)).toBe("架空の前架空の1行目\n架空の2行目")
  })

  it("連続する2つの包みをどちらも外す", () => {
    const text = `\n${wrapped("0a1b", "架空A\n架空B")}\n\n${wrapped("2c3d", "架空C\n架空D")}\n`

    expect(withoutPastedContent(text)).toBe("架空A\n架空B架空C\n架空D")
  })

  it("開きと閉じの id が違う文はそのまま残す", () => {
    const text = `架空の前\n${wrapped("0a1b", "架空の本体", "2c3d")}\n架空の後`

    expect(withoutPastedContent(text)).toBe(text)
  })
})

describe("pastedPromptText", () => {
  it("改行を含む貼り付けを、貼った位置のまま包む", () => {
    const sent = pastedPromptText(
      "架空の前 架空A\n架空B 架空の後",
      ["\n架空A\n架空B\n"],
      idsOf("0a1b"),
    )

    expect(sent).toBe(`架空の前 \n${wrapped("0a1b", "架空A\n架空B")}\n 架空の後`)
  })

  it.each([
    ["1行の貼り付け", "架空の1行"],
    ["末尾の改行だけを含む1行の貼り付け", "架空の1行\n"],
    ["書き換えて文に残っていない貼り付け", "架空の別の\n貼り付け"],
  ])("%sは包まない", (_name, paste) => {
    const text = "架空の依頼 架空の1行"

    expect(pastedPromptText(text, [paste], idsOf())).toBe(text)
  })

  it("2つのブロックは別の id で包み、同じ id が返ったら引き直す", () => {
    const sent = pastedPromptText(
      "架空A\n架空B\n架空C\n架空D",
      ["架空A\n架空B", "架空C\n架空D"],
      idsOf("0a1b", "0a1b", "2c3d"),
    )

    expect(sent).toBe(
      `\n${wrapped("0a1b", "架空A\n架空B")}\n\n\n${wrapped("2c3d", "架空C\n架空D")}\n`,
    )
  })

  it("本体の中にある閉じタグの id は引き直す", () => {
    const body = '架空A\n</pasted_content id="0a1b">'

    expect(pastedPromptText(body, [body], idsOf("0a1b", "2c3d"))).toBe(
      `\n${wrapped("2c3d", body)}\n`,
    )
  })

  it("下に貼ったあと上に貼り足しても、両方を包む", () => {
    const sent = pastedPromptText(
      "架空の上1\n架空の上2\n架空の下1\n架空の下2",
      ["架空の下1\n架空の下2", "架空の上1\n架空の上2"],
      idsOf("0a1b", "2c3d"),
    )

    expect(sent).toContain(wrapped("0a1b", "架空の上1\n架空の上2"))
    expect(sent).toContain(wrapped("2c3d", "架空の下1\n架空の下2"))
  })

  it.each([
    ["文の途中", "架空の前\n架空A\n架空B\n架空の後"],
    ["文の先頭の字下げ", "  架空A\n架空B"],
    ["同じ貼り付けが2回", "架空A\n架空B\n架空A\n架空B"],
  ])("包みを外すと元の文に戻る（%s）", (_name, text) => {
    const paste = text.startsWith("  ") ? "  架空A\n架空B" : "架空A\n架空B"
    const sent = pastedPromptText(text, [paste, paste], idsOf("0a1b", "2c3d"))

    expect(sent).not.toBe(text)
    expect(withoutPastedContent(sent)).toBe(text)
  })

  it.each(["request", "aside"] as const)(
    "貼り付けを添えた %s のイベントは、文にタグも貼り付けの欄も持たない",
    (opening) => {
      const event = promptOpeningEvent(opening, {
        text: "架空A\n架空B",
        images: [],
        documents: [],
        pastes: ["架空A\n架空B"],
      })

      expect(event).toEqual({ kind: opening, text: "架空A\n架空B", images: [], documents: [] })
    },
  )
})
