// キャラクターパックを読む（定義の解釈は `parseCharacterDefinition` の仕事）。
// ここが持つのは `persona` の文字列を読むところまでで、`systemPrompt` の append は組み立てない。

import { statSync } from "node:fs"
import { basename, join } from "node:path"

import { unique } from "remeda"

import {
  type CharacterDefinition,
  type CharacterDefinitionProblem,
  type CharacterDefinitionReading,
  parseCharacterDefinition,
} from "../../../shared/character-pack/character-definition.ts"
import {
  type CharacterPackName,
  parseCharacterPackName,
  type UnreadableDefinition,
} from "../../../shared/character-pack/character.ts"
import { bundledFilePath, resolveBundledDir } from "../../adapter/bundled-path.ts"
import { readOptionalFile, readTextFile } from "../../adapter/lib/optional-file.ts"
import { tsukumoHomePath } from "../../adapter/tsukumo-home.ts"
import type { CharacterSource } from "../../core/config.ts"

/** 定義ファイルの名前。 */
export const CHARACTER_DEFINITION_FILE_NAME = "character.json"

/** 人格のファイル名。パックの中に無くてもよい（append が空になるだけ）。 */
export const PERSONA_FILE_NAME = "persona.md"

/** パックの保存先の名前。同梱側も起動先側も、この名前のディレクトリの下を見る（ホーム側は `TSUKUMO_HOME_PLACES`）。 */
const CHARACTER_DIR_NAME = "characters"

/**
 * 起動先（cwd）で見るパックの保存先。利用者が自分で用意した素材の保存先で、`.gitignore` 済み。
 * 同梱側と違い、ここは `characters/local` そのものが1つのパック。
 */
export const LOCAL_PACK_NAME = "local"

/** `TSUKUMO_CHARACTER` の指したパックで起動しない警告の、「定義（character.json）」に続く理由。 */
const STARTUP_DEFINITION_REJECTION = {
  absent: "が無い",
  unreadable: "が読めない",
  "not-object": "の形が違う",
} as const satisfies Record<"absent" | CharacterDefinitionProblem, string>

/**
 * キャラクターパックのディレクトリの既定値。自作で権利がクリーンな tsukumo-spirit を使う。
 * 同梱物なので cwd には依存させず、tsukumo 自身の場所からの相対で読む。
 */
export const DEFAULT_CHARACTER_DIR_RELATIVE_PATH: readonly string[] = [
  "characters",
  "tsukumo-spirit",
]

/** キャラクターパック1つ分。定義・人格が無い・壊れているときはそれぞれ undefined。 */
export type CharacterPack = {
  /** ディレクトリ名（`session.switchCharacter` の鍵）。 */
  readonly name: CharacterPackName
  readonly dir: string
  readonly definition?: CharacterDefinition
  /**
   * 人格（`persona.md` の全文）。無いパックでも起動する。
   * そのときの `systemPrompt` の append は tsukumo 側の規約（セリフの間合い・レポートの記法）だけになる。
   */
  readonly persona?: string
  /**
   * 素材の版（定義と素材のファイルの更新時刻のうち、いちばん新しいもの）。
   * 素材の URL の `?v=` に混ぜて、差し替えた素材をブラウザに取り直させるためだけにある。読めなければ undefined。
   */
  readonly revision?: string
  /** `listCharacterPacks` が付ける。この名前の最優先の版の `character.json` が読めないこと。 */
  readonly unreadableDefinition?: UnreadableDefinition
}

/**
 * パック1つを読む（`character.json` と `persona.md`）。
 * 無い・壊れているときは `definition: undefined`（立ち絵なしにフォールバック。そのまま `characterChangedEvent` へ渡してよい）。
 */
export function readCharacterPack(dir: string, name: CharacterPackName): CharacterPack {
  return packFrom(dir, name, readCharacterPackDefinition(dir))
}

/** パックの `character.json` を読んだ結果。`absent` はファイルが無い（定義がまだ無いパック）。 */
type PackDefinitionReading = { readonly kind: "absent" } | CharacterDefinitionReading

/** パックのディレクトリの `character.json` だけを読む。ファイルはあるのに開けないときも、中身が読めないのと同じ `unreadable`。 */
export function readCharacterPackDefinition(dir: string): PackDefinitionReading {
  const file = readTextFile(join(dir, CHARACTER_DEFINITION_FILE_NAME))
  switch (file.kind) {
    case "absent":
      return file
    case "unreadable":
      return { kind: "problem", problem: "unreadable" }
    case "read":
      return parseCharacterDefinition(file.content)
  }
}

export function packFrom(
  dir: string,
  name: CharacterPackName,
  reading: PackDefinitionReading,
): CharacterPack {
  const definition = reading.kind === "read" ? reading.definition : undefined
  return {
    name,
    dir,
    definition,
    persona: readOptionalFile(join(dir, PERSONA_FILE_NAME)),
    revision: readPackRevision(dir, definition),
  }
}

/**
 * 起動の指定（`TSUKUMO_CHARACTER`）か同梱の既定のディレクトリを、パックとして読む。
 * 指したディレクトリの名前がパックの名前として通らないとき・指したパックの定義が読めないときは、警告を1行出して同梱の既定を使う。
 * 同梱の既定そのものの定義は確かめない。
 */
export function readStartupCharacterPack(cwd: string, source: CharacterSource): CharacterPack {
  const specifiedDir = resolveBundledDir(
    source.kind === "directory" ? source.path : undefined,
    cwd,
    DEFAULT_CHARACTER_DIR_RELATIVE_PATH,
  )
  const specified = readSpecifiedPack(specifiedDir, source)
  if (specified.kind === "pack") {
    return specified.pack
  }

  process.stderr.write(
    `tsukumo: TSUKUMO_CHARACTER の「${basename(specifiedDir)}」は${specified.reason}ので、同梱の既定を使います\n`,
  )
  const defaultDir = resolveBundledDir(undefined, cwd, DEFAULT_CHARACTER_DIR_RELATIVE_PATH)
  const defaultName = parseCharacterPackName(basename(defaultDir))
  if (defaultName === undefined) {
    throw new Error(`同梱の既定のパックの名前が不正です: ${basename(defaultDir)}`)
  }

  return readCharacterPack(defaultDir, defaultName)
}

/** パックの探し先3箇所。`local` の1つ固定は起動先の側だけ。 */
export type CharacterPackRoots = {
  /** 同梱の `characters/`（tsukumo 自身の場所からの相対）。 */
  readonly bundled: string
  /** `~/.tsukumo/characters/`（画面から作ったパック。全プロジェクト共通）。 */
  readonly home: string
}

export function defaultCharacterPackRoots(): CharacterPackRoots {
  return { bundled: bundledFilePath(CHARACTER_DIR_NAME), home: homeCharacterDir() }
}

/** 画面から変えたパックの書き込み先の親（`~/.tsukumo/characters`）。書き込んでよいのはこの下だけ。 */
export function homeCharacterDir(): string {
  return tsukumoHomePath("characters")
}

/** 起動先のパックの保存先（`<cwd>/characters/local`）。ここだけは1つ固定。 */
export function localPackDir(cwd: string): string {
  return join(cwd, CHARACTER_DIR_NAME, LOCAL_PACK_NAME)
}

export function hasDefinition(dir: string): boolean {
  try {
    return statSync(join(dir, CHARACTER_DEFINITION_FILE_NAME)).isFile()
  } catch {
    // 定義ファイルが無い・読めないディレクトリはパックとして数えない
    return false
  }
}

/**
 * `character.json` の `portraits` `mini` `face` `background` `diaryFont` に載っているファイル名の一覧（重複なし）。
 * 顔もミニ立ち絵も背景も日記の書体も同じ経路（`/character/<pack>/<file>`）で配るので、ここに入れないと 404 になる。
 * 画面から直したときにホームへ写すのもこの一覧なので、ここに入れないとホームの写しからも欠ける。
 */
export function characterPackFileNames(definition?: CharacterDefinition): readonly string[] {
  if (definition === undefined) {
    return []
  }

  const fileNames = [
    ...Object.values(definition.portraits),
    definition.mini,
    definition.face,
    definition.background?.image,
    definition.diaryFont,
  ].filter(isDefined)
  return unique(fileNames)
}

/**
 * 一覧の並びのうち、`current` と同じ名前のものを `current` に置き換える（一覧に無ければ末尾に足す）。
 * 一覧を読んだあとに持ち替えたパック（画面から変えた直後・`TSUKUMO_CHARACTER` で別の場所を指したとき）でも、画面に出すもの・配るものが「いま出しているもの」とずれない。
 */
export function withCurrentPack(
  current: CharacterPack,
  packs: readonly CharacterPack[],
): readonly CharacterPack[] {
  return packs.some((pack) => pack.name === current.name)
    ? packs.map((pack) => (pack.name === current.name ? current : pack))
    : [...packs, current]
}

/** 起動の指定のパックで起動してよいか。断るときは警告の文の「〜ので」の前に入る理由を返す。 */
function readSpecifiedPack(
  dir: string,
  source: CharacterSource,
):
  | { readonly kind: "pack"; readonly pack: CharacterPack }
  | { readonly kind: "rejected"; readonly reason: string } {
  const name = parseCharacterPackName(basename(dir))
  if (name === undefined) {
    return { kind: "rejected", reason: "名前が半角英数字と . _ - だけではない" }
  }

  const reading = readCharacterPackDefinition(dir)
  if (source.kind === "directory" && reading.kind !== "read") {
    return {
      kind: "rejected",
      reason: `定義（character.json）${STARTUP_DEFINITION_REJECTION[reading.kind === "absent" ? "absent" : reading.problem]}`,
    }
  }
  return { kind: "pack", pack: packFrom(dir, name, reading) }
}

/**
 * 素材の版。定義ファイルと、配る素材すべて（{@link characterPackFileNames}）の更新時刻のうち、いちばん新しいものをそのまま文字列にする。
 * 配る素材の一部が入っていないと、そのファイルだけ差し替えても版が変わらず、長期にキャッシュされた古い中身が出続ける。
 * 1つも読めなければ undefined。
 */
function readPackRevision(dir: string, definition?: CharacterDefinition): string | undefined {
  const fileNames = [CHARACTER_DEFINITION_FILE_NAME, ...characterPackFileNames(definition)]
  const times = fileNames.map((name) => modifiedAtMs(join(dir, name))).filter(isDefined)
  return times.length === 0 ? undefined : String(Math.max(...times))
}

function modifiedAtMs(path: string): number | undefined {
  try {
    return Math.trunc(statSync(path).mtimeMs)
  } catch {
    // 読めないファイルは更新時刻なしとして扱う
    return undefined
  }
}

function isDefined<T>(value?: T): value is T {
  return value !== undefined
}
