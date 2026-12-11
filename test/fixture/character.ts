// テストが使う、手で書いた架空のキャラクター1体分の組み立て（docs/coding-standards.md
// 「消すかどうか」の「同じモックの準備が複数ファイルに重複している → 準備を共通の
// フィクスチャに寄せる」）。
// 表情は全キーが必須の対応表なので、テストが手で書き下すと `EXPRESSIONS` に1つ足すたび各ファイルに1行ずつ増える。
// ここに既定を1つ置き、テストは違うところだけを渡す。
//
// 既定は「立ち絵が1枚も無い」（`toCharacterInfo` が定義の無いパックに返す形と同じ）。
// 立ち絵の有無はテストの主題になりうる（どの枠が埋まっているか・何枚出るか）ので、
// 「ある」ほうを呼ぶ側に書かせる。
//
// 入れ子は深い合成をしない。 `portraits` を組み立て関数として
// 別に出し、呼ぶ側が `portraits: portraits({ default: "…" })` と重ねる。どのキーを埋めたのかが
// 呼ぶ側の1行に出るのと、定義ファイルの形だけが要る場面（`expressionChoices` のテスト）でも
// そのまま使えるのが理由。
//
// 画面に渡る姿（`CharacterInfo`）の表は `default` に畳み済みなので、定義ファイル側の
// `portraits` とは別に `shownPortraits` を置く
// （`toCharacterInfo` と同じ畳み方で、呼ぶ側は「ある」ものだけを書く）。
//
// `character-changed` イベントは `{ kind } & CharacterInfo & { packs }`
// なので、`characterChangedEvent` は `characterInfo` に `kind` / `packs` を足して広げるだけ。
// 一覧の1件（`CharacterPackEntry`）は `characterPackEntry` で組む。

import {
  type CharacterDefinition,
  type DefinitionFields,
  parseCharacterDefinition,
} from "../../src/shared/character-pack/character-definition.ts"
import {
  type CharacterInfo,
  type CharacterPackEntry,
  type CharacterPackName,
  parseCharacterPackName,
} from "../../src/shared/character-pack/character.ts"
import { type Expression, EXPRESSIONS } from "../../src/shared/character-pack/expression.ts"
import type { SessionEvent } from "../../src/shared/session/session-event.ts"

/** パックの名前として通る文字列を検査済みの型にする。通らない文字列を渡したテストの書き間違いは throw で落とす。 */
export function characterPackName(value: string): CharacterPackName {
  const name = parseCharacterPackName(value)
  if (name === undefined) {
    throw new Error(`パックの名前として通らない: ${value}`)
  }
  return name
}

/** 画面に渡る姿（`SessionState.character` と `character-changed` の中身）。 */
export function characterInfo(overrides: Partial<CharacterInfo> = {}): CharacterInfo {
  return {
    pack: characterPackName("fictional"),
    name: "架空の精霊",
    definedName: "架空の精霊",
    accent: undefined,
    chatAccent: undefined,
    expressions: [{ name: "default", role: "通常", label: "通常" }],
    portraits: undefined,
    expressionsWithPortrait: [],
    mini: undefined,
    hasOwnMini: false,
    face: undefined,
    faceAtByExpression: {},
    tagline: undefined,
    userCall: undefined,
    miniCall: undefined,
    background: undefined,
    diaryFont: undefined,
    editable: true,
    ...overrides,
  }
}

/**
 * キャラクターパックが決まった（`character-changed`）イベント。`packs` の既定は
 * `characterInfo()` の既定と同じ1枠（`characterPackEntry("fictional", "架空の精霊")`）。
 * 切り替え先が複数あるテストは呼ぶ側で渡す。
 */
export function characterChangedEvent(
  overrides: Partial<CharacterInfo> = {},
  packs: readonly CharacterPackEntry[] = [characterPackEntry("fictional", "架空の精霊")],
): Extract<SessionEvent, { readonly kind: "character-changed" }> {
  return { kind: "character-changed", ...characterInfo(overrides), packs }
}

/**
 * パックの一覧の1件。姿は `characterInfo` の既定にパックの名前と表示名を入れたもので、
 * 使用中でも消せもしない（選択肢として並べるだけのテストが多いため）。違うところは
 * `overrides` で渡す。
 */
export function characterPackEntry(
  name: string,
  label: string,
  overrides: Partial<Omit<CharacterPackEntry, "name" | "label">> = {},
): CharacterPackEntry {
  const packName = characterPackName(name)
  return {
    name: packName,
    label,
    character: characterInfo({ pack: packName, name: label }),
    inUse: false,
    removal: "none",
    personaBody: "",
    ...overrides,
  }
}

/** 定義ファイル（character.json）を読んだ形。値はファイル名で、URL ではない。 */
export function characterDefinition(
  overrides: Partial<CharacterDefinition> = {},
): CharacterDefinition {
  return {
    name: "架空の精霊",
    accent: undefined,
    chatAccent: undefined,
    // 表情のラベル（定義ファイル側の言葉）。立ち絵と同じ形の対応表なので同じ既定を使う。
    expressions: NO_EXPRESSION_VALUES,
    portraits: portraits(),
    mini: undefined,
    face: undefined,
    tagline: undefined,
    userCall: undefined,
    miniCall: undefined,
    background: undefined,
    diaryFont: undefined,
    ...overrides,
  }
}

/** `character.json` の文字列を読んだ定義。読めない文字列を渡したテストの書き間違いは throw で落とす。 */
export function definitionOf(json: string): CharacterDefinition {
  return readDefinitionJson(json).definition
}

/** `character.json` の文字列の、書き戻しの土台になる生の欄。読めない文字列は throw で落とす。 */
export function fieldsOf(json: string): DefinitionFields {
  return readDefinitionJson(json).fields
}

function readDefinitionJson(json: string) {
  const reading = parseCharacterDefinition(json)
  if (reading.kind !== "read") {
    throw new Error(`定義として読めない: ${reading.problem}`)
  }
  return reading
}

/** characters/tsukumo-spirit/character.json と同じ形の、手で書いた架空の定義。 */
export const FULL_DEFINITION_JSON = JSON.stringify({
  name: "架空の精霊",
  license: "テスト用に手で書いたもの",
  accent: "#f2b0a0",
  expressions: {
    default: "通常",
    thinking: "作業中",
    proud: "どや顔",
    flustered: "あわあわ",
  },
  portraits: {
    default: "default.svg",
    thinking: "thinking.svg",
    proud: "proud.svg",
    flustered: "flustered.svg",
  },
})

/** 表情 → 立ち絵（`CharacterInfo` では URL、`CharacterDefinition` ではファイル名）。 */
export function portraits(
  overrides: Partial<Record<Expression, string>> = {},
): Readonly<Record<Expression, string | undefined>> {
  return { ...NO_EXPRESSION_VALUES, ...overrides }
}

/**
 * 画面に渡る立ち絵（URL）。渡した表情だけが自分の絵を持ち、残りは `default` の絵に畳む
 * （`toCharacterInfo` と同じ）。`characterInfo({ ...shownPortraits({ default: "…" }) })` と広げて使う。
 */
export function shownPortraits(
  urls: { readonly default: string } & Partial<Record<Expression, string>>,
): Pick<CharacterInfo, "portraits" | "expressionsWithPortrait"> {
  const own = portraits(urls)
  return {
    portraits: {
      default: urls.default,
      thinking: own.thinking ?? urls.default,
      proud: own.proud ?? urls.default,
      flustered: own.flustered ?? urls.default,
      serious: own.serious ?? urls.default,
      curious: own.curious ?? urls.default,
      sad: own.sad ?? urls.default,
      excited: own.excited ?? urls.default,
      bored: own.bored ?? urls.default,
    },
    expressionsWithPortrait: EXPRESSIONS.filter((expression) => own[expression] !== undefined),
  }
}

/** 表情ごとの対応表の「1つも無い」。立ち絵（URL・ファイル名）とラベルの両方に使う。 */
const NO_EXPRESSION_VALUES = {
  default: undefined,
  thinking: undefined,
  proud: undefined,
  flustered: undefined,
  serious: undefined,
  curious: undefined,
  sad: undefined,
  excited: undefined,
  bored: undefined,
} satisfies Readonly<Record<Expression, string | undefined>>
