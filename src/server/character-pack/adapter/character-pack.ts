// キャラクターパックを読む。`character.json` とその立ち絵ファイルの実際の I/O はここに閉じる（定義の解釈は `parseCharacterDefinition` の仕事）。
// ここが持つのは `persona` の文字列を読むところまでで、`systemPrompt` の append は組み立てない。
//
// 素材の中身（SVG・画像のバイト列）は `SessionState` にも `character-changed` イベントにも乗せない。
// ブラウザは `/character/<pack>/<file>` から取りに行く。

import { readdirSync, statSync } from "node:fs"
import { basename, join } from "node:path"

import { unique } from "remeda"

import {
  type CharacterAssetLocation,
  portraitImageMimeType,
} from "../../../shared/character-pack/character-asset.ts"
import {
  type CharacterDefinition,
  type CharacterDefinitionProblem,
  type CharacterDefinitionReading,
  parseCharacterDefinition,
} from "../../../shared/character-pack/character-definition.ts"
import { diaryFontMimeType } from "../../../shared/character-pack/character-diary-font.ts"
import {
  type CharacterPackEntry,
  type CharacterPackName,
  type CharacterPackPlace,
  type CharacterPackRemoval,
  parseCharacterPackName,
  toCharacterInfo,
  type UnreadableDefinition,
} from "../../../shared/character-pack/character.ts"
import { personaBody } from "../../../shared/character-pack/persona-section.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"
import { bundledFilePath, resolveBundledDir } from "../../adapter/bundled-path.ts"
import {
  readOptionalBinaryFile,
  readOptionalFile,
  readTextFile,
} from "../../adapter/lib/optional-file.ts"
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
const LOCAL_PACK_NAME = "local"

/**
 * 一覧の先頭に置くパックの名前。このプロジェクトの顔なので、名前順で後ろに回さない。
 * どの保存先にあっても（ホームで上書きされても）先頭に来る。
 */
const LEADING_PACK_NAME = "tsukumo"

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
  /** {@link listCharacterPacks} が付ける。この名前の最優先の版の `character.json` が読めないこと。 */
  readonly unreadableDefinition?: UnreadableDefinition
}

/**
 * パック1つを読む（`character.json` と `persona.md`）。
 * 無い・壊れているときは `definition: undefined`（立ち絵なしにフォールバック。そのまま {@link characterChangedEvent} へ渡してよい）。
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

/**
 * このパックを画面から変えてよいか。
 * 書き込み先はホームの1箇所だけなので、探索の順でホームに勝つもの（起動先の `characters/local` と同じ名前のパック）だけは false にする。
 * 書いても次の起動では起動先のほうが読まれて、変更が消えたように見える。
 * 最優先の版の定義が読めないパックも false にする（写す前に断る。読めない中身に1欄を重ねると、ほかの欄が全部消える）。
 */
export function isEditableCharacterPack(pack: CharacterPack, cwd: string): boolean {
  return (
    pack.unreadableDefinition === undefined &&
    !(pack.name === LOCAL_PACK_NAME && hasDefinition(localPackDir(cwd)))
  )
}

/**
 * このパックを画面から消すと何が起きるか。
 * 消せるのは一覧に勝ち残ったパックがホームの版そのもの（`<roots.home>/<name>`）のときだけで、同梱にも同じ名前があれば、消したあとは同梱の版が一覧に戻る（`"revert-to-bundled"`）。
 *
 * 起動先の `characters/local` はホームより後ろで勝つので、ホームに同じ名前があってもここで `"none"` になる。
 * 使用中かどうかは見ない（画面は `inUse` と合わせて押せなくし、消す側は別に断る）。
 *
 * 画面に配る値と、消す側が断る判断の両方がこれを通るので、出した口と通る口がずれない。
 */
export function characterPackRemoval(
  pack: CharacterPack,
  roots: CharacterPackRoots,
): CharacterPackRemoval {
  if (pack.dir !== join(roots.home, pack.name)) {
    return "none"
  }
  return hasDefinition(join(roots.bundled, pack.name)) ? "revert-to-bundled" : "delete"
}

/**
 * 切り替えられるパックを列挙する。探し先は3箇所:
 *
 * 1. tsukumo 同梱の `characters/` の各ディレクトリ（`character.json` があるものだけ）
 * 2. `~/.tsukumo/characters/` の各ディレクトリ（画面から作った・変えたパック）
 * 3. 起動先の `characters/local/`（利用者が自分で用意した素材。ここは1つ固定）
 *
 * 同名は後ろが勝つ（ホームは同梱を上書きし、起動先はそのホームにも勝つ）。
 * ただし定義の読めない版は、同名の読める版を隠さない。出すのは読める版のうち最も優先されるもので、最優先の版が読めなければ `unreadableDefinition` を付ける。
 * 並びはこの3箇所の順（各保存先の中は名前順）で、`tsukumo` だけは先頭に出す。
 * 読めないディレクトリは黙って飛ばす（一覧が短くなるだけで、起動は止めない）。
 *
 * `roots` は同梱とホームの保存先（既定は {@link defaultCharacterPackRoots}）。
 * `warnSkipped` は名前の検査で落とした名前の警告の出し方。引き直す側が {@link createSkippedPackWarner} を1つ持ち回ると、同じ名前の警告は1回になる。
 */
export function listCharacterPacks(
  cwd: string,
  roots: CharacterPackRoots = defaultCharacterPackRoots(),
  warnSkipped: (name: string) => void = createSkippedPackWarner(),
): readonly CharacterPack[] {
  const local = localPackDir(cwd)
  const localName = parseCharacterPackName(LOCAL_PACK_NAME)
  const dirs = [
    ...listPackDirs(roots.bundled, "bundled", warnSkipped),
    ...listPackDirs(roots.home, "home", warnSkipped),
    ...(hasDefinition(local) && localName !== undefined
      ? [{ dir: local, name: localName, place: "local" as const }]
      : []),
  ]

  // 同梱 → ホーム → 起動先の順に並べてあるので、名前ごとの後ろの版ほど優先される。
  const versions = dirs.map(({ dir, name, place }) => {
    const reading = readCharacterPackDefinition(dir)
    return { place, reading, pack: packFrom(dir, name, reading) }
  })
  const byName = Map.groupBy(versions, (version) => version.pack.name)
  const packs = [...byName.values()].flatMap((ofName) => {
    const top = ofName.at(-1)
    const shown = ofName.findLast((version) => version.reading.kind === "read") ?? top
    if (top === undefined || shown === undefined) {
      return []
    }
    return top.reading.kind === "problem"
      ? [
          {
            ...shown.pack,
            unreadableDefinition: { problem: top.reading.problem, place: top.place },
          },
        ]
      : [shown.pack]
  })
  return [
    ...packs.filter((pack) => pack.name === LEADING_PACK_NAME),
    ...packs.filter((pack) => pack.name !== LEADING_PACK_NAME),
  ]
}

/**
 * 起こしたとき・起こし直したとき・画面からパックを変えたり作ったりしたときに流す `character-changed` イベント。
 * いま出しているパックの姿と、全パックぶんの一覧（{@link CharacterPackEntry}）を一緒に組む。
 * 中身は URL と選択肢だけで、素材そのものは含まない。
 *
 * `packs` は {@link listCharacterPacks} の並び。同じ名前のものは `current` に置き換えて並べる（{@link withCurrentPack}）。
 * 配る側の {@link readCharacterAsset} と同じ規則にしておかないと、一覧に載せた URL が配れなくなる。
 */
export function characterChangedEvent(
  current: CharacterPack,
  packs: readonly CharacterPack[],
  cwd: string,
  roots: CharacterPackRoots = defaultCharacterPackRoots(),
): SessionEvent {
  const entries = withCurrentPack(current, packs).map((pack) =>
    toCharacterPackEntry(pack, pack === current, cwd, roots),
  )
  return {
    kind: "character-changed",
    ...toCharacterPackEntry(current, true, cwd, roots).character,
    packs: entries,
  }
}

export type CharacterAssetFile = {
  readonly contentType: string
  readonly content: Buffer
}

/**
 * 配る1件。`versioned` は、要求の `?v=` がそのパックの今の版（{@link CharacterPack.revision}）と一致したこと。
 * 一致しない URL を長期にキャッシュさせると、差し替えたあとも古い中身が残る。
 */
export type ServedCharacterAssetFile = CharacterAssetFile & { readonly versioned: boolean }

/**
 * `/character/<pack>/<file>` が配ってよい1件を読む。
 * パック名は一覧（`current` で置き換えたもの。{@link withCurrentPack}）と突き合わせるだけで、パスには使わない（無い名前・`..` は見つからずに undefined）。
 * ファイル名の判断は {@link readCharacterPackFile} に任せる。
 */
export function readCharacterAsset(
  current: CharacterPack,
  packs: readonly CharacterPack[],
  location: CharacterAssetLocation,
  version?: string,
): ServedCharacterAssetFile | undefined {
  const pack = findCharacterPack(current, packs, location.pack)
  const file = pack === undefined ? undefined : readCharacterPackFile(pack, location.fileName)
  return pack === undefined || file === undefined
    ? undefined
    : { ...file, versioned: version !== undefined && version === pack.revision }
}

/**
 * 一覧（`current` で置き換えたもの。{@link withCurrentPack}）から名前でパックを1つ引く（無ければ undefined）。
 * 素材を配る側と画面から変える側が同じ規則で引くので、一覧に載せた名前は配れるし変えられる。名前はパスに使わない。
 */
export function findCharacterPack(
  current: CharacterPack,
  packs: readonly CharacterPack[],
  name: CharacterPackName,
): CharacterPack | undefined {
  return withCurrentPack(current, packs).find((listed) => listed.name === name)
}

/** 一覧から落とした名前を警告する関数を作る。一覧は何度も引き直すので、同じ名前の警告は作った関数ごとに1回だけにする。 */
export function createSkippedPackWarner(): (name: string) => void {
  const warned = new Set<string>()
  return (name) => {
    if (warned.has(name)) {
      return
    }

    warned.add(name)
    process.stderr.write(
      `tsukumo: キャラクターパック「${name}」は名前が半角英数字と . _ - だけではないので、一覧に載せません\n`,
    )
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
 * パック1つの中で、配ってよい1件を読む。`character.json` に載っているファイル名（{@link characterPackFileNames}）だけを許す。
 * パスから組み立てないので、`..` を含む要求や定義に無い名前は undefined になる（呼び出し側は404にする）。
 */
function readCharacterPackFile(
  pack: CharacterPack,
  fileName: string,
): CharacterAssetFile | undefined {
  if (!characterPackFileNames(pack.definition).includes(fileName)) {
    return undefined
  }

  const contentType = characterAssetContentType(fileName)
  if (contentType === undefined) {
    return undefined
  }

  const content = readOptionalBinaryFile(join(pack.dir, fileName))
  return content === undefined ? undefined : { contentType, content }
}

/**
 * 一覧の並びのうち、`current` と同じ名前のものを `current` に置き換える（一覧に無ければ末尾に足す）。
 * 一覧を読んだあとに持ち替えたパック（画面から変えた直後・`TSUKUMO_CHARACTER` で別の場所を指したとき）でも、画面に出すもの・配るものが「いま出しているもの」とずれない。
 */
function withCurrentPack(
  current: CharacterPack,
  packs: readonly CharacterPack[],
): readonly CharacterPack[] {
  return packs.some((pack) => pack.name === current.name)
    ? packs.map((pack) => (pack.name === current.name ? current : pack))
    : [...packs, current]
}

function toCharacterPackEntry(
  pack: CharacterPack,
  inUse: boolean,
  cwd: string,
  roots: CharacterPackRoots,
): CharacterPackEntry {
  return {
    name: pack.name,
    label: pack.definition?.name ?? pack.name,
    character: toCharacterInfo({
      definition: pack.definition,
      pack: pack.name,
      revision: pack.revision,
      editable: isEditableCharacterPack(pack, cwd),
    }),
    inUse,
    removal: characterPackRemoval(pack, roots),
    personaBody: personaBody(pack.persona ?? ""),
    unreadableDefinition: pack.unreadableDefinition,
  }
}

function characterAssetContentType(fileName: string): string | undefined {
  // 立ち絵・背景の拡張子でなければ、日記の書体（woff2 / woff / ttf / otf）かどうかを見る。
  return portraitImageMimeType(fileName) ?? diaryFontMimeType(fileName)
}

function isDefined<T>(value?: T): value is T {
  return value !== undefined
}

/**
 * 保存先の直下で、`character.json` を持つディレクトリだけを、名前順に返す。読めなければ空。
 * `readdirSync` の順はファイルシステム任せなので、並べないと `<select>` の並びが環境によって変わる。
 */
function listPackDirs(
  root: string,
  place: CharacterPackPlace,
  warnSkipped: (name: string) => void,
): readonly {
  readonly dir: string
  readonly name: CharacterPackName
  readonly place: CharacterPackPlace
}[] {
  let names: readonly string[]
  try {
    names = readdirSync(root)
  } catch {
    // パックの保存先がまだ無いときは、パックが無いものとして空に倒す
    return []
  }

  return names
    .toSorted((a, b) => a.localeCompare(b))
    .filter((name) => hasDefinition(join(root, name)))
    .flatMap((name) => {
      const parsed = parseCharacterPackName(name)
      if (parsed === undefined) {
        warnSkipped(name)
        return []
      }

      return [{ dir: join(root, name), name: parsed, place }]
    })
}

function packFrom(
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

/** 起動先のパックの保存先（`<cwd>/characters/local`）。ここだけは1つ固定。 */
function localPackDir(cwd: string): string {
  return join(cwd, CHARACTER_DIR_NAME, LOCAL_PACK_NAME)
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

function hasDefinition(dir: string): boolean {
  try {
    return statSync(join(dir, CHARACTER_DEFINITION_FILE_NAME)).isFile()
  } catch {
    // 定義ファイルが無い・読めないディレクトリはパックとして数えない
    return false
  }
}
