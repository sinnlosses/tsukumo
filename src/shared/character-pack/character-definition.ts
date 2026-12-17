// `character.json` そのものの形。
// 読み取り（解析）と、画面から変えられる1件を重ねた書き戻しの欄を持つ。
// 扱うのは文字列までで、ファイルを読み書きするのは呼び出し側。
//
// character.json は利用者が用意する外部由来のファイルなので構造を信用しない。
// unknown で受けて検証し、欄が無い・壊れているときは undefined に落とす。
// ファイルそのものが読めないときは、定義が無いのとは分けて読めない理由を返す（読めない中身に書き戻すと、手で書いた欄が全部消えるため）。

import { fromKeys, isPlainObject } from "remeda"

import { countGraphemes } from "../utils/grapheme.ts"
import { nonBlankString } from "../utils/non-blank-string.ts"
import { optionalString } from "../utils/optional-string.ts"
import { parseJson } from "../utils/parse-json.ts"
import { type CharacterBackground, toCharacterBackground } from "./character-background.ts"
import { isDiaryFontFileName } from "./character-diary-font.ts"
import { EXPRESSIONS, type Expression, type RemovableExpression } from "./expression.ts"

/** 立ち絵の絵の幅と高さに対する割合で示した顔の位置（左上が 0・0、右下が 1・1）。 */
export type FaceAt = { readonly x: number; readonly y: number }

/** `faceAt` を持たないパックが使う顔の位置。 */
export const DEFAULT_FACE_AT: FaceAt = { x: 0.5, y: 0.25 }

/**
 * character.json の中身。`portraits` は「あるものだけでよい」。
 * 無い表情はキーごと消すのではなく値を undefined にして持つ。
 * 読まないキー（古い版が書いたものなど）は無視する。
 */
export type CharacterDefinition = {
  readonly name?: string
  /**
   * 表情名 → 日本語ラベル（`speak` の説明と立ち絵の alt に出る）。
   * 定義に無い表情は `expressionChoices` が表情名そのものをラベルにする。
   */
  readonly expressions: Readonly<Record<Expression, string | undefined>>
  /**
   * キャラクターの色。画面全体（吹き出し・選ばれたタブ・フォーカスの輪など）に効く。
   * 無ければ画面側の既定値に落ちる。
   */
  readonly accent?: string
  /**
   * 雑談中だけ効くキャラクターの色。`accent` と同じ枠を、モードに応じて差し替えるだけ。
   * 任意で、無いパックは雑談中も `accent` のまま。
   */
  readonly chatAccent?: string
  readonly portraits: Readonly<Record<Expression, string | undefined>>
  /**
   * ミニ立ち絵の素材のファイル名（レポートの筆先に添う1体）。
   * 任意で、無いパックは `portraits.default` の縮小に落ちる。
   * 表情では変わらないので `portraits` とは別の1件で持つ。
   */
  readonly mini?: string
  /**
   * 帯の左端に出す顔の素材のファイル名。表情では変わらない1枚で、正方形を勧める。
   * 任意で、無ければ帯には何も出さない（`mini` や `portraits` からのフォールバックはしない）。
   */
  readonly face?: string
  /**
   * 立ち絵の絵の中で顔がある位置。絵の幅と高さに対する割合（0〜1）で、吹き出しの尾が顔へ向くのに使う。
   * 任意で、無い・読めない値のパックは画面側の既定（`x: 0.5`・`y: 0.25`）に落ちる。
   */
  readonly faceAt?: FaceAt
  /**
   * 表情ごとの顔の位置。立ち絵は表情で構図が変わるので、`faceAt` より先に引く。
   * 任意で、あるものだけでよい。読めない値の表情は持たず、`faceAt` に落ちる。
   */
  readonly faceAtByExpression?: Readonly<Partial<Record<Expression, FaceAt>>>
  /**
   * 自己紹介文。雑談中のサイドバーのプロフィールで、名前の下に1行添える。
   * 任意で、無いパックは名前だけになる。空白だけの値は無いのと同じに畳む（札に空の行が出ないように）。
   */
  readonly tagline?: string
  /**
   * キャラクターが利用者を呼ぶ言葉。
   * 任意で、無いパックは呼び名を付けない。空白だけの値は無いのと同じに畳む。
   */
  readonly userCall?: string
  /**
   * ミニ立ち絵をキャラクターの世界で何と呼ぶか。ミニ立ち絵の alt に出る。
   * 任意で、無いパックは画面側の中立な呼び名に落ちる。空白だけの値は無いのと同じに畳む。
   */
  readonly miniCall?: string
  /**
   * キャラビューに敷く背景。素材のファイル名と覆いの不透明度の組で、無ければ背景そのものが出ない（既定の絵には落ちない）。
   * 読めない値は {@link toCharacterBackground} が undefined か帯の中の値に畳む。
   */
  readonly background?: CharacterBackground
  /**
   * 日記の本文に効かせる書体のファイル名。任意で、無いパックは `--font-serif`（端末の明朝体）のまま。
   * パックに同梱した書体ファイル（`woff2` / `woff` / `ttf` / `otf`）だけを指せる。
   * 読めない・パックの外を指す値は {@link isDiaryFontFileName} が undefined に畳む。
   * 効くのは成果の画面の日記の吹き出しと日記帳の見開きの本文だけ（レポートやセリフの吹き出しの書体は変えない）。
   */
  readonly diaryFont?: string
}

/** `unreadable` は JSON として読めない（BOM・末尾カンマ・0バイトを含む）、`not-object` は最上位がオブジェクトでない。 */
export type CharacterDefinitionProblem = "unreadable" | "not-object"

/**
 * 書き戻しの土台になる、`character.json` の最上位の欄の生の表。
 * 定義を組み直して書き戻すと利用者が手で書いた値（`license` など読まない欄も）が消えるので、書き換えはこの表に重ねる。
 */
export type DefinitionFields = Readonly<Record<string, unknown>>

export type CharacterDefinitionReading =
  | {
      readonly kind: "read"
      readonly definition: CharacterDefinition
      readonly fields: DefinitionFields
    }
  | { readonly kind: "problem"; readonly problem: CharacterDefinitionProblem }

export function parseCharacterDefinition(content: string): CharacterDefinitionReading {
  const value = parseJson(content)
  if (value === undefined) {
    return { kind: "problem", problem: "unreadable" }
  }
  if (!isPlainObject(value)) {
    return { kind: "problem", problem: "not-object" }
  }
  return { kind: "read", definition: toCharacterDefinition(value), fields: value }
}

/** 書き出す `character.json` の中身。利用者があとから手で編集するファイルなので、1行に潰さず2スペースで整形する。 */
export function definitionJson(fields: DefinitionFields): string {
  return `${JSON.stringify(fields, undefined, 2)}\n`
}

/** `portraits` の当該の表情だけを差し替え、ほかの欄はそのまま残す。 */
export function definitionWithPortrait(
  fields: DefinitionFields,
  expression: Expression,
  fileName: string,
): DefinitionFields {
  return withNestedField(fields, "portraits", expression, fileName)
}

/** 立ち絵1件を消す。受け取れるのは必須でない表情だけ（`default` は {@link RemovableExpression} の型で入らない）。 */
export function definitionWithoutPortrait(
  fields: DefinitionFields,
  expression: RemovableExpression,
): DefinitionFields {
  return withNestedField(fields, "portraits", expression, undefined)
}

/** 画面の差し色のうちどちらを差すか。`work` は仕事中（`accent`）、`chat` は雑談中だけ（`chatAccent`）に対応する。 */
const ACCENT_TARGETS = ["work", "chat"] as const

export type AccentTarget = (typeof ACCENT_TARGETS)[number]

/** 外から届いた文字列が {@link ACCENT_TARGETS} のいずれかかどうかを検証する。 */
export function isAccentTarget(value: string): value is AccentTarget {
  return ACCENT_TARGETS.some((target) => target === value)
}

/** 差し色として受け付ける形（`<input type="color">` が渡す `#rrggbb`。大文字も通す）か。 */
export function isAccentColor(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value)
}

/** 画面の差し色（`accent` / `chatAccent`）1件を差し替える。ほかの欄はそのまま残す。 */
export function definitionWithAccent(
  fields: DefinitionFields,
  target: AccentTarget,
  color: string,
): DefinitionFields {
  return withTopLevelField(fields, target === "work" ? "accent" : "chatAccent", color)
}

/**
 * `chatAccent` を消す（画面の「仕事と同じにする」）。
 * `accent` を消す口は無い（`accent` が無いと吹き出しなど画面全体の色が既定値へ落ちてしまうため）。
 */
export function definitionWithoutChatAccent(fields: DefinitionFields): DefinitionFields {
  return withTopLevelField(fields, "chatAccent", undefined)
}

/**
 * 表示名として受け付ける長さの上限。作るときと `characterPack.setProfile` で変えるときの両方の境界がこれを見る。
 * 数え方は書記素（見た目の1字。絵文字の ZWJ 列は1字）で、UTF-16 の単位ではない。
 * 文字種は縛らない（表示名は日本語も使える。長さだけがネットワーク越しに届く値としての素朴な歯止め）。
 */
export const MAX_CHARACTER_NAME_LENGTH = 100

/** 表示名が上限（書記素で {@link MAX_CHARACTER_NAME_LENGTH}）に収まるか。 */
export function isWithinCharacterNameLength(name: string): boolean {
  // 書記素は UTF-16 の単位より必ず少ないので、長さが上限以下なら数えずに通せる。
  return (
    name.length <= MAX_CHARACTER_NAME_LENGTH || countGraphemes(name) <= MAX_CHARACTER_NAME_LENGTH
  )
}

/** 自己紹介文として受け付ける長さの上限。「1行」の性質は覚えたこと1行の上限（`MAX_REMEMBERED_LINE_LENGTH`）と同じ値に揃える。 */
export const MAX_CHARACTER_TAGLINE_LENGTH = 120

/**
 * 表示名（`character.json` の `name`）を差し替える。
 * 空文字（前後の空白だけも含む）は書かない。
 * 名前が無い定義は読む側がパックの id へ落とすので、ここでわざわざ id を書き込まない。
 */
export function definitionWithName(fields: DefinitionFields, name: string): DefinitionFields {
  return withTopLevelField(fields, "name", name.trim() === "" ? undefined : name)
}

/**
 * 自己紹介文（`tagline`）を差し替える。
 * 空文字は消すのと同じ（{@link toCharacterDefinition} の読み取りが空白だけの値を無いものへ畳むのに揃える）。
 */
export function definitionWithTagline(fields: DefinitionFields, tagline: string): DefinitionFields {
  return withTopLevelField(fields, "tagline", tagline.trim() === "" ? undefined : tagline)
}

/** 表情の名前（`expressions` の値）として受け付ける長さの上限。表情のカードの2行目に収まる長さで止める。 */
export const MAX_EXPRESSION_LABEL_LENGTH = 20

/**
 * 表情の名前（`expressions`）を、渡した表情の分だけ差し替える。
 * 渡していない表情と、表情でない欄はそのまま残す。
 * 空文字（前後の空白だけも含む）はその表情の名前を消すのと同じ（読む側は役割の名だけを出す）。
 */
export function definitionWithExpressionLabels(
  fields: DefinitionFields,
  labels: Readonly<Partial<Record<Expression, string>>>,
): DefinitionFields {
  const edited = {
    ...asRecord(fields["expressions"]),
    ...fromKeys(
      EXPRESSIONS.filter((expression) => labels[expression] !== undefined),
      (expression) => nonBlankString(labels[expression]?.trim()),
    ),
  }
  return { ...fields, expressions: edited }
}

/** 帯の左端・一覧の丸・名乗りの大きな丸に出す顔（`character.json` の `face`）を差し替える。 */
export function definitionWithFace(fields: DefinitionFields, fileName: string): DefinitionFields {
  return withTopLevelField(fields, "face", fileName)
}

/** 顔を消す（消すと帯・一覧・名乗りの丸には何も出なくなる。点線の丸に戻る）。 */
export function definitionWithoutFace(fields: DefinitionFields): DefinitionFields {
  return withTopLevelField(fields, "face", undefined)
}

/** ミニ立ち絵（`character.json` の `mini`）を差し替える。 */
export function definitionWithMini(fields: DefinitionFields, fileName: string): DefinitionFields {
  return withTopLevelField(fields, "mini", fileName)
}

/** ミニ立ち絵を外す（外すと表示は `portraits.default` の縮小に落ちる）。 */
export function definitionWithoutMini(fields: DefinitionFields): DefinitionFields {
  return withTopLevelField(fields, "mini", undefined)
}

/**
 * 背景の素材を差し替える。
 * 覆いの不透明度（`veil`）はそのまま残す（キャラクター画面から変えられるのは素材だけで、濃さは定義ファイルを手で直す）。
 */
export function definitionWithBackground(
  fields: DefinitionFields,
  fileName: string,
): DefinitionFields {
  return withNestedField(fields, "background", "image", fileName)
}

/**
 * 背景を消す。
 * 消すのは素材の指定だけで、`veil` は残る（もう一度差したときにその人が書いた濃さが戻る。素材が無ければ背景は出ない）。
 */
export function definitionWithoutBackground(fields: DefinitionFields): DefinitionFields {
  return withNestedField(fields, "background", "image", undefined)
}

function toCharacterDefinition(value: Readonly<Record<string, unknown>>): CharacterDefinition {
  return {
    name: typeof value.name === "string" ? value.name : undefined,
    accent: typeof value.accent === "string" ? value.accent : undefined,
    chatAccent: typeof value.chatAccent === "string" ? value.chatAccent : undefined,
    expressions: toExpressionLabels(value.expressions),
    portraits: toPortraits(value.portraits),
    mini: toPackFileName(value.mini),
    face: toPackFileName(value.face),
    faceAt: toFaceAt(value.faceAt),
    faceAtByExpression: toFaceAtByExpression(value.faceAtByExpression),
    tagline: nonBlankString(value.tagline),
    userCall: nonBlankString(value.userCall),
    miniCall: nonBlankString(value.miniCall),
    background: toCharacterBackground(value.background),
    diaryFont: toDiaryFont(value.diaryFont),
  }
}

/** `faceAt` を読む。x・y が 0〜1 の数の組だけ通し、それ以外は undefined（既定の位置に落ちる）。 */
function toFaceAt(value: unknown): FaceAt | undefined {
  if (!isPlainObject(value)) {
    return undefined
  }
  const { x, y } = value
  return isUnitInterval(x) && isUnitInterval(y) ? { x, y } : undefined
}

/** `faceAtByExpression` を読む。表情名のキーで、`faceAt` と同じ検証を通った値だけ残す。読めなければ空の表。 */
function toFaceAtByExpression(value: unknown): Readonly<Partial<Record<Expression, FaceAt>>> {
  const record = isPlainObject(value) ? value : {}
  const entries = EXPRESSIONS.flatMap((expression) => {
    const faceAt = toFaceAt(record[expression])
    return faceAt === undefined ? [] : [[expression, faceAt] as const]
  })
  return Object.fromEntries(entries)
}

function isUnitInterval(value: unknown): value is number {
  return typeof value === "number" && value >= 0 && value <= 1
}

/** `diaryFont` を読む。文字列でない・パックの外を指す形は undefined（既定の明朝体に落ちる）。 */
function toDiaryFont(value: unknown): string | undefined {
  return typeof value === "string" && isDiaryFontFileName(value) ? value : undefined
}

/** 素材のファイル名を読む。文字列でない・パックの直下の1件を指さない名前は undefined（配る側はこの名前をパックのディレクトリにつなぐ）。 */
function toPackFileName(value: unknown): string | undefined {
  return typeof value === "string" && isPackLocalFileName(value) ? value : undefined
}

function isPackLocalFileName(name: string): boolean {
  return name !== "" && name !== "." && !/[/\\]/.test(name) && !name.includes("..")
}

function toExpressionLabels(source: unknown): Readonly<Record<Expression, string | undefined>> {
  const record = isPlainObject(source) ? source : {}
  return fromKeys(EXPRESSIONS, (expression) => stringField(record, expression))
}

function toPortraits(source: unknown): Readonly<Record<Expression, string | undefined>> {
  const record = isPlainObject(source) ? source : {}
  return fromKeys(EXPRESSIONS, (expression) => toPackFileName(record[expression]))
}

function stringField(record: Readonly<Record<string, unknown>>, key: string): string | undefined {
  return optionalString(record[key])
}

/**
 * 入れ子の欄1つを差し替える。入れ子がオブジェクトでなければ、その入れ子だけを作り直す。
 * 値が undefined の欄は {@link definitionJson} の `JSON.stringify` が落とすので、それが「消す」になる。
 */
function withNestedField(
  fields: DefinitionFields,
  group: "portraits" | "background",
  key: string,
  value?: string,
): DefinitionFields {
  return { ...fields, [group]: { ...asRecord(fields[group]), [key]: value } }
}

function withTopLevelField(
  fields: DefinitionFields,
  key: "accent" | "chatAccent" | "name" | "tagline" | "face" | "mini",
  value?: string,
): DefinitionFields {
  return { ...fields, [key]: value }
}

function asRecord(value: unknown): Readonly<Record<string, unknown>> {
  return isPlainObject(value) ? value : {}
}
