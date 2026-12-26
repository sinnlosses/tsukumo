import { describe, expect, it } from "vitest"

import { mainViewEntries } from "../../../../../src/browser/domain/main-view/main-view-entry.ts"
import { turnAsides } from "../../../../../src/browser/domain/main-view/main-view-shape.ts"
import { mainViewTurns } from "../../../../../src/browser/domain/main-view/main-view.ts"
import { asidePromptText } from "../../../../../src/server/session-driver/core/aside-prompt.ts"
import { progressNudgeSendText } from "../../../../../src/server/session-driver/core/progress-nudge.ts"
import { EMPTY_INPUT_LEDGER } from "../../../../../src/server/session-driver/core/session/input-ledger.ts"
import { toRestoredEvents } from "../../../../../src/server/session-driver/core/session/session-restore.ts"
import { applyRestoredEvents } from "../../../../../src/server/session/core/event/restored-event.ts"
import type { SessionEvent } from "../../../../../src/shared/session/session-event.ts"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { EXPRESSIONS } from "../../../../fixture/sdk-assistant-message.ts"
import {
  assistantMessage,
  SPEAK_TOOL_FULL_NAME,
  userMessage,
} from "../../../../fixture/sdk-message.ts"
import { requestEvent } from "../../../../fixture/session-event.ts"
import { eventsOf } from "../../../../fixture/session-restore.ts"

/** `getSessionMessages` がメッセージに載せる出自の欄（`is_meta`・`origin`・`isCompletedLocalCommand`）を足す。 */
function withFields(message: unknown, fields: Readonly<Record<string, unknown>>): unknown {
  return Object.assign({}, message, fields)
}

describe("toRestoredEvents", () => {
  // SDK が展開したスラッシュコマンドは、入力欄から打ったときの見え方（`/<name>` の1行）に
  // 畳む。入力は架空のコマンド名で自分で組む（実物の transcript は使わない）。
  it("引数の無いスラッシュコマンドは `/<name>` の1行に畳む", () => {
    const messages = [
      userMessage(
        "<command-name>/架空コマンド</command-name>\n" +
          "            <command-message>架空コマンド</command-message>\n" +
          "            <command-args></command-args>",
      ),
    ]

    expect(eventsOf(messages)).toEqual([
      requestEvent("/架空コマンド"),
      { kind: "turn-finished", outcome: { kind: "completed" } },
    ])
  })

  it("引数のあるスラッシュコマンドは `/<name> <args>` に畳む", () => {
    const messages = [
      userMessage(
        "<command-name>/架空コマンド</command-name>\n<command-args>架空の引数</command-args>",
      ),
    ]

    expect(eventsOf(messages)).toEqual([
      requestEvent("/架空コマンド 架空の引数"),
      { kind: "turn-finished", outcome: { kind: "completed" } },
    ])
  })

  it("仕掛けが欄を付けて差し込んだ user メッセージは依頼として起こさない", () => {
    const messages = [
      withFields(userMessage("<local-command-caveat>架空の断り書き</local-command-caveat>"), {
        is_meta: true,
      }),
      withFields(
        userMessage('<agent-message from="架空のエージェント">架空の伝言</agent-message>'),
        {
          is_meta: true,
          origin: { kind: "peer", from: "架空のID" },
        },
      ),
      userMessage([{ type: "text", text: "架空の依頼" }]),
    ]

    expect(eventsOf(messages)).toEqual([
      requestEvent(),
      { kind: "turn-finished", outcome: { kind: "completed" } },
    ])
  })

  it("is_meta が付いていれば、知らないタグの塊でも依頼として起こさない", () => {
    const messages = [
      userMessage("架空の依頼"),
      withFields(userMessage("<架空の新しいタグ>架空の差し込み</架空の新しいタグ>"), {
        is_meta: true,
      }),
    ]

    expect(eventsOf(messages).map((event) => event.kind)).toEqual(["request", "turn-finished"])
  })

  it("origin の kind が human でない user メッセージは、地の文でも依頼として起こさない", () => {
    const messages = [
      userMessage("架空の依頼"),
      withFields(userMessage("架空の地の文"), { origin: { kind: "架空の出どころ" } }),
    ]

    expect(eventsOf(messages).map((event) => event.kind)).toEqual(["request", "turn-finished"])
  })

  it.each([
    ["is_meta が無くても", {}],
    ["is_meta が付いていても", { is_meta: true }],
  ])("origin の kind が human の user メッセージは、%s依頼にする", (_name, extra) => {
    const messages = [
      withFields(userMessage("架空の依頼"), { origin: { kind: "human" }, ...extra }),
    ]

    expect(eventsOf(messages)).toEqual([
      requestEvent(),
      { kind: "turn-finished", outcome: { kind: "completed" } },
    ])
  })

  it("origin の kind が task-notification の user メッセージは、本文によらず続きのターンを始める", () => {
    const messages = [
      userMessage("架空の依頼"),
      withFields(userMessage("架空の知らせ"), { origin: { kind: "task-notification" } }),
    ]

    expect(eventsOf(messages).map((event) => event.kind)).toEqual([
      "request",
      "turn-finished",
      "turn-resumed",
      "turn-finished",
    ])
  })

  it("仕掛けが is_meta を付けて差し込んだ user メッセージは、塊の外の文面ごと依頼として起こさない", () => {
    const messages = [
      Object.assign(
        {},
        userMessage(
          '架空の前置き\n<agent-message from="架空のエージェント">架空の伝言</agent-message>\n\n架空の断り書き',
        ),
        { is_meta: true },
      ),
      userMessage([{ type: "text", text: "架空の依頼" }]),
    ]

    expect(eventsOf(messages)).toEqual([
      requestEvent(),
      { kind: "turn-finished", outcome: { kind: "completed" } },
    ])
  })

  it("欄の無い user メッセージは、仕掛けと同じ名前のタグを含んでもそのままの文面で依頼にする", () => {
    const notification = "<task-notification>\n<task-id>架空のID</task-id>\n</task-notification>"
    const reminder =
      "架空の依頼の前半\n<system-reminder>架空の文面</system-reminder>\n架空の依頼の後半"
    const stdout = "<local-command-stdout>架空の文面</local-command-stdout>"
    const finished: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }

    expect(
      eventsOf([userMessage(notification), userMessage(reminder), userMessage(stdout)]),
    ).toEqual([
      requestEvent(notification),
      finished,
      requestEvent(reminder),
      finished,
      requestEvent(stdout),
      finished,
    ])
  })

  it.each([
    ["origin が無くても", {}],
    ["origin が human でも", { origin: { kind: "human" } }],
  ])(
    "isCompletedLocalCommand のコマンドの行は依頼に畳み、同じ欄の出力は、%s依頼として起こさない",
    (_name, origin) => {
      const messages = [
        withFields(
          userMessage(
            "<command-name>/架空コマンド</command-name>\n<command-message>架空コマンド</command-message>\n<command-args></command-args>",
          ),
          { ...origin, isCompletedLocalCommand: true },
        ),
        withFields(userMessage("<local-command-stdout>架空の出力</local-command-stdout>"), {
          ...origin,
          isCompletedLocalCommand: true,
        }),
        assistantMessage([{ type: "text", text: "架空の本文" }]),
      ]

      expect(eventsOf(messages)).toEqual([
        requestEvent("/架空コマンド"),
        { kind: "utterance", text: "架空の本文" },
        { kind: "turn-finished", outcome: { kind: "completed" } },
      ])
    },
  )

  it("包んだ user メッセージは補足メッセージに戻り、組み直した姿でも札は増えず、知らせのあとの続きのセリフは答えにならない", () => {
    const speak = (id: string, text: string): unknown =>
      assistantMessage([
        {
          type: "tool_use",
          id,
          name: SPEAK_TOOL_FULL_NAME,
          input: { text, expression: "default" },
        },
      ])
    const messages = [
      userMessage("架空の依頼"),
      speak("t-1", "任せてくるね"),
      // 説明が「委譲中」に限っていた頃の包みも読める。
      userMessage(
        "<tsukumo-aside>\ntsukumo の差し込み。委譲中に利用者が送った補足メッセージ。`speak` を 1 回で答え、`report` は呼ばない\n架空の問い\n</tsukumo-aside>",
      ),
      speak("t-2", "架空の答え"),
      withFields(
        userMessage("<task-notification>\n<task-id>架空のID</task-id>\n</task-notification>"),
        { origin: { kind: "task-notification" } },
      ),
      speak("t-3", "架空の続き"),
    ]

    const events = eventsOf(messages)
    expect(events.map((event) => event.kind)).toEqual([
      "request",
      "speech",
      "speak-drawn",
      "turn-finished",
      "aside",
      "speech",
      "speak-drawn",
      "turn-finished",
      "turn-resumed",
      "speech",
      "speak-drawn",
      "turn-finished",
    ])
    expect(events[4]).toEqual({ kind: "aside", text: "架空の問い", images: [], documents: [] })

    const state = applyRestoredEvents(
      INITIAL_SESSION_STATE,
      toRestoredEvents(messages, EXPRESSIONS, EMPTY_INPUT_LEDGER),
      0,
    )
    const turns = mainViewTurns(mainViewEntries(state), { report: false, utterance: false }, true)
    expect(turns).toHaveLength(1)
    expect(turns[0] === undefined ? [] : turnAsides(turns[0])).toEqual([
      { text: "架空の問い", answer: { kind: "answered", text: "架空の答え" } },
    ])
  })

  it("貼り付けを包んだ依頼と補足メッセージは、タグの無い文に組み直す", () => {
    const pasted =
      '\n<pasted_content id="0a1b">\n架空の1行目\n架空の2行目\n</pasted_content id="0a1b">\n'
    const messages = [userMessage(pasted), userMessage(asidePromptText(`架空の前置き${pasted}`))]

    const texts = eventsOf(messages).flatMap((event) =>
      event.kind === "request" || event.kind === "aside" ? [event.text] : [],
    )
    expect(texts).toEqual(["架空の1行目\n架空の2行目", "架空の前置き架空の1行目\n架空の2行目"])
  })

  it("進みの差し込みの包みは依頼に戻さず、続きのターンの始まりにする", () => {
    const messages = [
      withFields(userMessage("架空の依頼"), { origin: { kind: "human" } }),
      withFields(userMessage(progressNudgeSendText({ kind: "nudge", summary: "架空の進み" }, "")), {
        origin: { kind: "human" },
      }),
    ]

    const events = eventsOf(messages)
    expect(events.map((event) => event.kind)).toEqual([
      "request",
      "turn-finished",
      "turn-resumed",
      "turn-finished",
    ])
  })

  it("is_meta の要約がバックグラウンドタスクの知らせを含んでも、続きのターンにはしない", () => {
    const messages = [
      userMessage("架空の依頼"),
      Object.assign(
        {},
        userMessage(
          "架空の要約\n<task-notification>\n<task-id>架空のID</task-id>\n</task-notification>",
        ),
        { is_meta: true },
      ),
    ]

    expect(eventsOf(messages).map((event) => event.kind)).toEqual(["request", "turn-finished"])
  })
})

describe("toRestoredEvents の添えた画像", () => {
  // 駆動が送る形（image,text の順・base64）を手で組む。中身は合成の数バイト（実物の画像は使わない）。
  function imageBlock(mediaType: string, data: string) {
    return { type: "image", source: { type: "base64", media_type: mediaType, data } }
  }

  function promptImagesOf(messages: unknown): readonly (readonly string[])[] {
    return toRestoredEvents(messages, EXPRESSIONS, EMPTY_INPUT_LEDGER).map(
      ({ promptImages }) => promptImages,
    )
  }

  it("依頼に添えた画像を、並びのまま原寸の data URL にして依頼の出来事に添える", () => {
    const messages = [
      userMessage([
        imageBlock("image/png", "AQID"),
        imageBlock("image/jpeg", "BAUG"),
        { type: "text", text: "架空の依頼" },
      ]),
    ]

    expect(eventsOf(messages)[0]).toEqual(requestEvent("架空の依頼"))
    expect(promptImagesOf(messages)).toEqual([
      ["data:image/png;base64,AQID", "data:image/jpeg;base64,BAUG"],
      [],
    ])
  })

  it("補足メッセージに添えた画像も添える", () => {
    const messages = [
      userMessage("架空の依頼"),
      userMessage([
        imageBlock("image/webp", "AQID"),
        { type: "text", text: asidePromptText("架空の脇") },
      ]),
    ]

    expect(eventsOf(messages).map((event) => event.kind)).toContain("aside")
    expect(promptImagesOf(messages).flat()).toEqual(["data:image/webp;base64,AQID"])
  })

  it("base64 でないもの・受け付けない種類の画像は添えない", () => {
    const messages = [
      userMessage([
        { type: "image", source: { type: "url", url: "https://example.invalid/架空.png" } },
        imageBlock("image/svg+xml", "AQID"),
        { type: "text", text: "架空の依頼" },
      ]),
    ]

    expect(promptImagesOf(messages)).toEqual([[], []])
  })

  it("ツールの結果に入った画像は依頼の画像にしない", () => {
    const messages = [
      userMessage("架空の依頼"),
      userMessage([
        {
          type: "tool_result",
          tool_use_id: "toolu_架空",
          content: [imageBlock("image/png", "AQID")],
        },
        imageBlock("image/png", "AQID"),
      ]),
    ]

    expect(promptImagesOf(messages).flat()).toEqual([])
  })
})

describe("toRestoredEvents の添えた文書", () => {
  // 駆動が送る形（document,text の順。PDF は base64、テキストは text の source）を手で組む。中身は架空の数バイト。
  const PDF_BASE64 = "JVBERi0xLjc="
  const TEXT_CONTENT = "架空の本文の中身"

  function pdfBlock(title?: string) {
    return {
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: PDF_BASE64 },
      ...(title === undefined ? {} : { title }),
    }
  }

  function textDocumentBlock(title: string) {
    return {
      type: "document",
      source: { type: "text", media_type: "text/plain", data: TEXT_CONTENT },
      title,
    }
  }

  const MESSAGES_WITH_DOCUMENTS = [
    userMessage([
      pdfBlock("架空の資料.pdf"),
      textDocumentBlock("架空のメモ.md"),
      { type: "text", text: "架空の依頼" },
    ]),
  ]

  it("依頼に添えた文書は、名前・種類・大きさだけを記録に戻し、中身を戻さない", () => {
    const state = applyRestoredEvents(
      INITIAL_SESSION_STATE,
      toRestoredEvents(MESSAGES_WITH_DOCUMENTS, EXPRESSIONS, EMPTY_INPUT_LEDGER),
      0,
    )

    const request = state.records.find((record) => record.kind === "request")
    expect(request?.kind === "request" ? request.documents : []).toEqual([
      { format: "pdf", name: "架空の資料.pdf", bytes: 8 },
      { format: "text", name: "架空のメモ.md", bytes: 24 },
    ])
    const serialized = JSON.stringify(state)
    expect(serialized).not.toContain(PDF_BASE64)
    expect(serialized).not.toContain(TEXT_CONTENT)
  })

  it("文書だけを添えた依頼は、格納先へ渡す画像の原寸を持たない", () => {
    expect(
      toRestoredEvents(MESSAGES_WITH_DOCUMENTS, EXPRESSIONS, EMPTY_INPUT_LEDGER).map(
        ({ promptImages }) => promptImages,
      ),
    ).toEqual([[], []])
  })

  it("補足メッセージに添えた文書も戻す", () => {
    const messages = [
      userMessage("架空の依頼"),
      userMessage([
        textDocumentBlock("架空のメモ.md"),
        { type: "text", text: asidePromptText("架空の脇") },
      ]),
    ]

    expect(eventsOf(messages).find((event) => event.kind === "aside")).toEqual({
      kind: "aside",
      text: "架空の脇",
      images: [],
      documents: [{ format: "text", name: "架空のメモ.md", bytes: 24 }],
    })
  })

  it("名前に使えない title（無い・空・256字）の文書は、種類の語を名前にする", () => {
    const messages = [
      userMessage([
        pdfBlock(),
        textDocumentBlock(""),
        textDocumentBlock("架".repeat(256)),
        { type: "text", text: "架空の依頼" },
      ]),
    ]

    const request = eventsOf(messages)[0]
    expect(request?.kind === "request" ? request.documents.map(({ name }) => name) : []).toEqual([
      "PDF",
      "テキスト",
      "テキスト",
    ])
  })
})
