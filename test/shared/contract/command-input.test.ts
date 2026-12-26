import { describe, expect, it } from "vitest"

import {
  MAX_CHARACTER_NAME_LENGTH,
  MAX_CHARACTER_TAGLINE_LENGTH,
} from "../../../src/shared/character-pack/character-definition.ts"
import {
  MAX_PERSONA_BODY_LENGTH,
  REMEMBERED_SECTION_HEADING,
} from "../../../src/shared/character-pack/persona-section.ts"
import { MAX_REMEMBERED_LINE_LENGTH } from "../../../src/shared/chat/persona-memory.ts"
import { MAX_SHOWN_WELCOME_GREETING_LENGTH } from "../../../src/shared/recommendation/welcome-greeting.ts"
import { commandContract } from "../../../src/shared/rpc.ts"
import { MAX_PROMPT_ATTACHMENTS } from "../../../src/shared/session-driver/prompt-attachment.ts"
import { MAX_PROMPT_IMAGE_THUMBNAIL_DATA_URL_LENGTH } from "../../../src/shared/session-driver/prompt-image.ts"

/** 手続きの名前（`session.prompt` のように機能と手続きを `.` で繋いだもの）→ 入力のスキーマ。 */
const INPUT_SCHEMAS = new Map(
  Object.entries(commandContract).flatMap(([feature, procedures]) =>
    Object.entries(procedures).map(
      ([name, procedure]) => [`${feature}.${name}`, procedure["~orpc"].inputSchema] as const,
    ),
  ),
)

/**
 * 契約の手続き1つの入力として検証する。通れば受け手が受け取る形（`default` を埋めたもの）、
 * 通らなければ undefined（入力の無い手続きは何でも通さない）。
 */
function parseInput(procedure: `${string}.${string}`, value: unknown): unknown {
  const schema = INPUT_SCHEMAS.get(procedure)
  if (schema === undefined) {
    return undefined
  }
  const parsed = schema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

// 立ち絵の代わりに使う、PNG の署名の8バイトだけの架空の data URL。
const TINY_PNG_DATA_URL = "data:image/png;base64,iVBORw0KGgo="

/** 依頼に添える画像1枚ぶん（原寸とコピーの対）。どちらも手で作った最小の data URL。 */
const TINY_PROMPT_IMAGE = { full: TINY_PNG_DATA_URL, thumbnail: TINY_PNG_DATA_URL }

const SVG_DATA_URL = "data:image/svg+xml;base64,AAAA"

/** 画像を `count` 枚添えた `prompt`（ほかの欄は通る形で固定する）。 */
function promptWithImages(images: readonly unknown[]): unknown {
  return { text: "架空の依頼", images }
}

/** 文書を添えた `prompt`（ほかの欄は通る形で固定する）。 */
function promptWithDocuments(
  documents: readonly unknown[],
  images: readonly unknown[] = [],
): unknown {
  return { text: "架空の依頼", images, documents }
}

const MIB = 1024 * 1024

/** `%PDF-1.7` で始まり、デコード後がちょうど `bytes` バイトになる架空の PDF 1件。 */
function pdfDocument(bytes: number): unknown {
  const header = "%PDF-1.7"
  const content = `${header}${"x".repeat(bytes - header.length)}`
  return {
    format: "pdf",
    name: "架空の資料.pdf",
    data: `data:application/pdf;base64,${Buffer.from(content).toString("base64")}`,
  }
}

/** 架空のテキスト1件。 */
function textDocument(text: string): unknown {
  return { format: "text", name: "架空のメモ.md", text }
}

/** `characterPack.create` の入力（通る形に `overrides` を重ねる。`undefined` を渡した欄は省く）。 */
function createCharacter(overrides: Record<string, unknown>): unknown {
  return Object.fromEntries(
    Object.entries({
      id: "fictional-2",
      name: "",
      tagline: "",
      portraits: { default: TINY_PNG_DATA_URL },
      accent: "#b8c7ff",
      chatAccent: "#eaa77a",
      persona: "",
      ...overrides,
    }).filter(([, value]) => value !== undefined),
  )
}

describe("コマンドの契約の入力（受け付ける形）", () => {
  it("prompt を受け付ける", () => {
    expect(parseInput("session.prompt", { text: "架空の依頼" })).toEqual({
      text: "架空の依頼",
      // 添えない依頼は、field ごと省いた形で届いて空に畳まれる。
      images: [],
      documents: [],
      routing: "new-request",
    })
    expect(
      parseInput("session.prompt", { text: "架空の依頼", routing: "aside-while-working" }),
    ).toMatchObject({ routing: "aside-while-working" })
  })

  it("prompt は貼り付けた文を受け付ける", () => {
    const pastes = ["架空の1行目\n架空の2行目"]

    expect(parseInput("session.prompt", { text: "架空の依頼", pastes })).toMatchObject({ pastes })
  })

  it("送り方 ask は指した所を伴うときだけ受け付ける", () => {
    const target = {
      label: { section: "架空の節", component: "架空の表", row: "架空の行" },
      key: { reportToolUseId: "toolu_fictional", componentId: "c1", rowIndex: 2 },
    }
    expect(
      parseInput("session.prompt", { text: "架空の問い", routing: "ask", target }),
    ).toMatchObject({ routing: "ask", target })
    expect(parseInput("session.prompt", { text: "架空の問い", routing: "ask" })).toBeUndefined()
  })

  it("nudge・interrupt は入力を持たない（押した事実だけが届く）", () => {
    // 文面の欄が無いのが nudge の形そのもの（送る一言は
    // `CHAT_NUDGE_PROMPT` が持つ。docs/architecture/screen-design.md「雑談モードの画面」）。
    expect(INPUT_SCHEMAS.get("session.nudge")).toBeUndefined()
    expect(INPUT_SCHEMAS.get("session.interrupt")).toBeUndefined()
  })

  it("session.recordWelcomeGreeting は上限までの文と知っている表情を受け付ける", () => {
    const text = "あ".repeat(MAX_SHOWN_WELCOME_GREETING_LENGTH)
    expect(parseInput("session.recordWelcomeGreeting", { text, expression: "curious" })).toEqual({
      text,
      expression: "curious",
    })
  })

  it.each([
    ["session.switchSession", { sessionId: "s-fictional" }],
    ["characterPack.clearBackground", { pack: "fictional-2" }],
    ["characterPack.delete", { pack: "fictional-2" }],
    ["characterPack.generateFromPortrait", { portrait: TINY_PNG_DATA_URL }],
  ] as const)("%s は通る形の入力をそのまま受け付ける", (procedure, input) => {
    expect(parseInput(procedure, input)).toEqual(input)
  })

  it("characterPack.create の名前と人格は空文字でも受け付ける（空なら書き込む側が id へ落とす・人格を書かない）", () => {
    expect(parseInput("characterPack.create", createCharacter({}))).toMatchObject({
      name: "",
      persona: "",
    })
  })

  it("名前の上限は書記素で数える（家族の絵文字 100 個は通り、101 個は落とす）", () => {
    const joiner = String.fromCodePoint(0x200d)
    const family = [0x1f468, 0x1f469, 0x1f467, 0x1f466]
      .map((codePoint) => String.fromCodePoint(codePoint))
      .join(joiner)
    for (const [procedure, build] of [
      ["characterPack.create", (name: string) => createCharacter({ name })],
      [
        "characterPack.setProfile",
        (name: string) => ({ pack: "fictional", name, tagline: "ひとこと" }),
      ],
    ] as const) {
      expect(parseInput(procedure, build(family.repeat(MAX_CHARACTER_NAME_LENGTH)))).toBeDefined()
      expect(
        parseInput(procedure, build(family.repeat(MAX_CHARACTER_NAME_LENGTH + 1))),
      ).toBeUndefined()
    }
  })

  it("session.answer は選んだ答えと任せた答えの混在を受け付ける", () => {
    const answer = {
      kind: "answers",
      answers: [{ kind: "chosen", labels: ["架空の案"] }, { kind: "entrusted" }],
    }

    expect(parseInput("session.answer", { id: "toolu_1", answer })).toEqual({
      id: "toolu_1",
      answer,
    })
  })

  it("上限の枚数までは、原寸とコピーの対をそのまま通す", () => {
    const images = Array.from({ length: MAX_PROMPT_ATTACHMENTS }, () => TINY_PROMPT_IMAGE)

    expect(parseInput("session.prompt", promptWithImages(images))).toEqual({
      text: "架空の依頼",
      images,
      documents: [],
      routing: "new-request",
    })
  })

  it("画像1枚と文書1件は、合わせて上限の内側なのでそのまま通す", () => {
    const documents = [textDocument("架空のメモ")]

    expect(
      parseInput("session.prompt", promptWithDocuments(documents, [TINY_PROMPT_IMAGE])),
    ).toEqual({
      text: "架空の依頼",
      images: [TINY_PROMPT_IMAGE],
      documents,
      routing: "new-request",
    })
  })

  it("5 MiB ちょうどの PDF と 128 KiB ちょうどのテキストは、上限の内側なので通す", () => {
    const documents = [pdfDocument(5 * MIB), textDocument("a".repeat(128 * 1024))]

    // 一致の比較は失敗の差分に数 MiB の文字列を出すので、通ったかどうかだけを見る。
    expect(parseInput("session.prompt", promptWithDocuments(documents)) !== undefined).toBe(true)
  })

  it("合わせた件数の検査は、送り方 ask の枝でも効く", () => {
    const target = {
      label: { section: "架空の節", component: "架空の表", row: "架空の行" },
      key: { reportToolUseId: "toolu_fictional", componentId: "c1", rowIndex: 2 },
    }
    const ask = (documents: readonly unknown[]) => ({
      text: "架空の問い",
      routing: "ask",
      target,
      images: [TINY_PROMPT_IMAGE],
      documents,
    })

    expect(parseInput("session.prompt", ask([textDocument("架空のメモ")]))).toBeDefined()
    expect(
      parseInput("session.prompt", ask([textDocument("架空のメモ"), textDocument("架空のメモ")])),
    ).toBeUndefined()
  })

  it("半角の英数字と `.` `_` `-` だけで `.` で始まらない名前なら、新しいパックを作らせる", () => {
    expect(parseInput("characterPack.create", createCharacter({ id: "my_pack-2.0" }))).toBeDefined()
  })
})

describe("コマンドの契約の入力（落とす形）", () => {
  const tooLargeThumbnail = `data:image/png;base64,${"A".repeat(
    MAX_PROMPT_IMAGE_THUMBNAIL_DATA_URL_LENGTH,
  )}`
  const tooManyImages = Array.from({ length: MAX_PROMPT_ATTACHMENTS + 1 }, () => TINY_PROMPT_IMAGE)
  const tinyText = textDocument("架空のメモ")
  const welcome = (text: string, expression: string) => ({ text, expression })
  const profile = (overrides: Record<string, unknown>) => ({
    pack: "fictional",
    name: "架空",
    tagline: "ひとこと",
    ...overrides,
  })

  // 名前はディレクトリ名になるので、パスの区切りと `..` を通さない。必須の立ち絵は消させない
  // （docs/architecture/character-pack.md「画面から作るときの保存先と受け取り方」）。
  const rejected: readonly (readonly [string, `${string}.${string}`, unknown])[] = [
    ["prompt の routing が知らない値", "session.prompt", { text: "架空の依頼", routing: "aside" }],
    ["空白だけの依頼", "session.prompt", { text: "   " }],
    ["上限を超えた依頼", "session.prompt", { text: "あ".repeat(20_001) }],
    [
      "貼り付けた文の字数の和が上限を超えた依頼",
      "session.prompt",
      { text: "架空の依頼", pastes: ["あ".repeat(10_000), "あ".repeat(10_001)] },
    ],
    [
      "枚数が上限を超えた依頼（1枚だけ落とさず、コマンドごと受け付けない）",
      "session.prompt",
      promptWithImages(tooManyImages),
    ],
    [
      "原寸もコピーも svg の画像（API が取らない）",
      "session.prompt",
      promptWithImages([{ full: SVG_DATA_URL, thumbnail: SVG_DATA_URL }]),
    ],
    [
      "原寸だけ svg の画像",
      "session.prompt",
      promptWithImages([{ full: SVG_DATA_URL, thumbnail: TINY_PNG_DATA_URL }]),
    ],
    ["data URL でない画像", "session.prompt", promptWithImages(["架空の文字列"])],
    [
      "対の片側（コピー）が欠けた画像",
      "session.prompt",
      promptWithImages([{ full: TINY_PNG_DATA_URL }]),
    ],
    [
      "対の片側（原寸）が欠けた画像",
      "session.prompt",
      promptWithImages([{ thumbnail: TINY_PNG_DATA_URL }]),
    ],
    [
      "コピーが大きすぎる画像（記録に残るのはコピーなので原寸より厳しく見る）",
      "session.prompt",
      promptWithImages([{ full: TINY_PNG_DATA_URL, thumbnail: tooLargeThumbnail }]),
    ],
    [
      "画像と文書を合わせて上限を超えた依頼",
      "session.prompt",
      promptWithDocuments([tinyText], [TINY_PROMPT_IMAGE, TINY_PROMPT_IMAGE]),
    ],
    [
      "文書だけで上限を超えた依頼",
      "session.prompt",
      promptWithDocuments([tinyText, tinyText, tinyText]),
    ],
    [
      "%PDF- で始まらない PDF",
      "session.prompt",
      promptWithDocuments([
        { format: "pdf", name: "架空.pdf", data: "data:application/pdf;base64,iVBORw0KGgo=" },
      ]),
    ],
    [
      "media type が application/pdf でない PDF",
      "session.prompt",
      promptWithDocuments([
        { format: "pdf", name: "架空.pdf", data: "data:image/png;base64,JVBERi0xLjc=" },
      ]),
    ],
    ["5 MiB を超えた PDF", "session.prompt", promptWithDocuments([pdfDocument(5 * MIB + 1)])],
    ["NUL を含むテキスト", "session.prompt", promptWithDocuments([textDocument("架空\0のメモ")])],
    [
      "128 KiB を超えたテキスト（UTF-8 のバイト数で数える）",
      "session.prompt",
      promptWithDocuments([textDocument("あ".repeat(Math.floor((128 * 1024) / 3) + 1))]),
    ],
    ["空のテキスト", "session.prompt", promptWithDocuments([textDocument("")])],
    [
      "名前の無い文書",
      "session.prompt",
      promptWithDocuments([{ format: "text", name: "", text: "架空のメモ" }]),
    ],
    [
      "知らない種類の文書",
      "session.prompt",
      promptWithDocuments([{ format: "docx", name: "架空.docx", text: "架空のメモ" }]),
    ],
    ["reflectAchievement の YYYY-MM-DD でない日付", "session.reflectAchievement", { date: "9/23" }],
    ["reflectAchievement の空の日付", "session.reflectAchievement", { date: "" }],
    ["recordWelcomeGreeting の空の文", "session.recordWelcomeGreeting", welcome("", "curious")],
    [
      "recordWelcomeGreeting の上限超えの文",
      "session.recordWelcomeGreeting",
      welcome("あ".repeat(MAX_SHOWN_WELCOME_GREETING_LENGTH + 1), "curious"),
    ],
    [
      "recordWelcomeGreeting の知らない表情",
      "session.recordWelcomeGreeting",
      welcome("架空の挨拶", "架空の顔"),
    ],
    ["clearBackground のパックの名前が無い", "characterPack.clearBackground", {}],
    ...["", "..", "../fictional", "fictional/other", ".hidden", "架空"].map(
      (pack) =>
        [
          `clearBackground のパックの名前 ${JSON.stringify(pack)}`,
          "characterPack.clearBackground",
          { pack },
        ] as const,
    ),
    [
      "clearPortrait で default を消そうとする（必須は消せない）",
      "characterPack.clearPortrait",
      { pack: "fictional", expression: "default" },
    ],
    [
      "create のペルソナが上限超え",
      "characterPack.create",
      createCharacter({ persona: "あ".repeat(MAX_PERSONA_BODY_LENGTH + 1) }),
    ],
    [
      "create のペルソナに覚えたことの節の見出しと同じ行がある",
      "characterPack.create",
      createCharacter({ persona: `口調の説明\n\n${REMEMBERED_SECTION_HEADING}\n\n続き` }),
    ],
    [
      "setPersona のペルソナに覚えたことの節の見出しと同じ行がある",
      "characterPack.setPersona",
      { pack: "fictional", persona: `口調の説明\n\n${REMEMBERED_SECTION_HEADING}\n\n続き` },
    ],
    [
      "setProfile の名前が長すぎる",
      "characterPack.setProfile",
      profile({ name: "あ".repeat(MAX_CHARACTER_NAME_LENGTH + 1) }),
    ],
    [
      "setProfile のひとことが長すぎる",
      "characterPack.setProfile",
      profile({ tagline: "あ".repeat(MAX_CHARACTER_TAGLINE_LENGTH + 1) }),
    ],
    [
      "setProfile のパックの名前がパスになる",
      "characterPack.setProfile",
      profile({ pack: "../escape" }),
    ],
    ["switchSession の空のID", "session.switchSession", { sessionId: "" }],
    ["switchSession のIDが無い", "session.switchSession", {}],
    ["switchSession のIDがパスを遡る綴り", "session.switchSession", { sessionId: "../s-1" }],
    ...[
      "../escape",
      "..",
      ".hidden",
      "nested/name",
      "back\\slash",
      "空白 入り",
      "日本語",
      "",
      "a".repeat(201),
    ].map(
      (id) =>
        [
          `create のパックの名前 ${JSON.stringify(id.length > 40 ? "長すぎる名前" : id)}`,
          "characterPack.create",
          createCharacter({ id }),
        ] as const,
    ),
    ...["日本語", "空白 入り", "../escape"].map(
      (name) =>
        [`switchCharacter のパックの名前 ${name}`, "session.switchCharacter", { name }] as const,
    ),
    [
      "generateFromPortrait の svg",
      "characterPack.generateFromPortrait",
      { portrait: `data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}` },
    ],
    [
      "generateFromPortrait の壊れた data URL",
      "characterPack.generateFromPortrait",
      { portrait: "data:image/png,AAAA" },
    ],
    ["generateFromPortrait の空", "characterPack.generateFromPortrait", { portrait: "" }],
    ...["../escape", "..", ".hidden", "nested/name", ""].map(
      (pack) =>
        [
          `delete のパックの名前 ${JSON.stringify(pack)}`,
          "characterPack.delete",
          { pack },
        ] as const,
    ),
    [
      "create の必須の立ち絵が欠けている",
      "characterPack.create",
      createCharacter({ portraits: {}, persona: undefined }),
    ],
    [
      "create の必須の立ち絵が data URL でない",
      "characterPack.create",
      createCharacter({
        portraits: { default: "data:text/plain;base64,AAAA" },
        persona: undefined,
      }),
    ],
    [
      "create の必須の立ち絵の中身が png でない",
      "characterPack.create",
      createCharacter({ portraits: { default: "data:image/png;base64,AAAA" } }),
    ],
    [
      "create の雑談の差し色が欠けている（両方 required）",
      "characterPack.create",
      createCharacter({ chatAccent: undefined, persona: undefined }),
    ],
    ["forgetRememberedLine の空の行", "chat.forgetRememberedLine", { line: "" }],
    [
      "forgetRememberedLine の上限を超えた行",
      "chat.forgetRememberedLine",
      { line: "あ".repeat(MAX_REMEMBERED_LINE_LENGTH + 1) },
    ],
    ["host.openFile の空の path", "host.openFile", { path: "" }],
    [
      "host.noticeView の知らない事象",
      "host.noticeView",
      { notice: { kind: "raise", event: "unknown" } },
    ],
    ["host.noticeView の kind の無い知らせ", "host.noticeView", { notice: { event: "done" } }],
    ["一覧に無いモデル", "session.setModel", { model: "gpt" }],
    ["一覧に無い許可モード", "session.setPermissionMode", { mode: "dontAsk" }],
    ["一覧に無い effort", "session.setEffort", { effort: "ultra" }],
    ["形の合わない答え", "session.answer", { id: "toolu_1", answer: { kind: "??" } }],
    ...[
      ["古い形（labels の配列の配列）", { kind: "answers", labels: [["答え"]] }],
      ["answers が文字列の配列", { kind: "answers", answers: ["答え"] }],
      ["answers が文字列", { kind: "answers", answers: "答え" }],
      ["answers が無い", { kind: "answers" }],
      [
        "chosen の labels が数の配列",
        { kind: "answers", answers: [{ kind: "chosen", labels: [1] }] },
      ],
      ["chosen の labels が無い", { kind: "answers", answers: [{ kind: "chosen" }] }],
      ["知らない kind の答え", { kind: "answers", answers: [{ kind: "unknown" }] }],
    ].map(
      ([name, answer]) =>
        [`answers の${String(name)}`, "session.answer", { id: "toolu_1", answer }] as const,
    ),
  ]

  it.each(rejected)("%s は undefined", (_, procedure, input) => {
    expect(parseInput(procedure, input)).toBeUndefined()
  })
})
