// 画面から届いたキャラクターの変更（新しいパックを作る・立ち絵と差し色と背景と表情の名前とペルソナを差し替える・パックを消す）をキャラクターパックに書き込む。
// 書き込んでよい・消してよいのは `~/.tsukumo/characters/<name>/` の下だけ。
//
// 新しいパックの `<name>` だけは外から受け取る。形は境界で見てあり、ここは既にある名前とぶつかったら書かない。
// ファイル名は外から受け取らない（表情と形式から組み立てる）ので、届いた文字列がパスの一部になる経路が無い。
// 書き込む先のパックはコマンドの `pack` で指す。名前は一覧と突き合わせて引くだけで、パスには使わない。
//
// 書き込む前に、書き込む先のパックをホームへ丸ごと写す（同梱のパックを直さないため）。
// ホームに既に同じ名前のパックがあるときは写さない（画面から重ねた変更を上書きしてしまわないため）。
//
// 失敗しても例外を投げない。受け付けられなかった回は undefined を返す。

// oxlint-disable-next-line tsukumo/write-file-sync-import -- 画像（バイナリ）の書き出し
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"

import { portraitImageMimeType } from "../../../shared/character-pack/character-asset.ts"
import {
  type CharacterDefinition,
  type DefinitionFields,
  definitionJson,
  definitionWithAccent,
  definitionWithExpressionLabels,
  definitionWithName,
  definitionWithoutChatAccent,
  definitionWithTagline,
} from "../../../shared/character-pack/character-definition.ts"
import {
  type CharacterPackRemoval,
  isCharacterPackNameTaken,
} from "../../../shared/character-pack/character.ts"
import { EXPRESSIONS, type RequiredExpression } from "../../../shared/character-pack/expression.ts"
import { personaWithBody } from "../../../shared/character-pack/persona-section.ts"
import {
  parsePortraitImage,
  portraitFileName,
} from "../../../shared/character-pack/portrait-image.ts"
import type {
  CharacterCreate,
  CharacterDelete,
  CharacterEdit,
} from "../../../shared/contract/character-pack.ts"
import { writeFileAtomic } from "../../adapter/lib/atomic-file.ts"
import { readOptionalFile } from "../../adapter/lib/optional-file.ts"
import {
  backgroundClearEdit,
  backgroundSetEdit,
  faceClearEdit,
  faceSetEdit,
  type ImageEdit,
  miniClearEdit,
  miniSetEdit,
  newDefinitionJson,
  portraitClearEdit,
  portraitSetEdit,
} from "../core/character-image-edit.ts"
import { findCharacterPack } from "./character-pack-asset.ts"
import { characterPackRemoval, isEditableCharacterPack } from "./character-pack-permission.ts"
import {
  type CharacterPack,
  CHARACTER_DEFINITION_FILE_NAME,
  characterPackFileNames,
  type CharacterPackRoots,
  defaultCharacterPackRoots,
  homeCharacterDir,
  PERSONA_FILE_NAME,
  readCharacterPack,
  readCharacterPackDefinition,
} from "./character-pack.ts"

/** 表情ごとの立ち絵のほかに1つのパックが持てる画像（ミニ立ち絵1・背景1・顔1）。 */
const EXTRA_IMAGE_FILES_PER_PACK = 3

/**
 * 1つのパックが持てる画像の数。表情の全体（{@link EXPRESSIONS}）＋ {@link EXTRA_IMAGE_FILES_PER_PACK}。
 * 数を直に書くと、表情を足したときに黙って足りなくなり、立ち絵を全部そろえたパックで背景の差し替えだけが弾かれる。
 */
const MAX_IMAGE_FILES_PER_PACK = EXPRESSIONS.length + EXTRA_IMAGE_FILES_PER_PACK

/**
 * `edit.pack` で指されたパックに編集1件を書き込み、書けたパックを読み直して返す。受け付けられなかったときは undefined:
 *
 * - 一覧（`current` と `packs`。素材を配るのと同じ `findCharacterPack` の規則）に無い名前
 * - 起動先の `characters/local` と同じ名前のパック（書いても次の起動で読まれない）
 * - 画像の数が {@link MAX_IMAGE_FILES_PER_PACK} を超える
 * - ディスクに書けない
 *
 * `root` は書き込み先の親（既定は `~/.tsukumo/characters`）。
 */
export function editCharacterPack(
  current: CharacterPack,
  packs: readonly CharacterPack[],
  edit: CharacterEdit,
  cwd: string,
  root: string = homeCharacterDir(),
): CharacterPack | undefined {
  const pack = findCharacterPack(current, packs, edit.pack)
  if (pack === undefined || !isEditableCharacterPack(pack, cwd)) {
    return undefined
  }

  const dir = join(root, pack.name)
  try {
    copyPackOnce(pack, dir)
    return applyEdit(dir, edit) ? readCharacterPack(dir, pack.name) : undefined
  } catch {
    // 書き換えに失敗したことは undefined で返し、呼び出し側が利用者へ拒否として伝える
    return undefined
  }
}

/**
 * 新しいキャラクターパックを1つ作り、作れたパックを読み直して返す。作らないときは undefined:
 *
 * - `taken`（いま切り替えられるパックの名前）に、大文字小文字を区別せずに同じ名前がある（探索の順で後ろが勝つので、黙って既存のパックを隠してしまわないため）
 * - 書き込み先に同じ名前のディレクトリが既にある（一覧に出ていない壊れたパックの保存先）
 * - ディスクに書けない（書きかけのディレクトリは消すので、欠けたパックは残らない）
 *
 * `default` の1枚があることは境界で済んでいる（`CharacterCreate` の `portraits` が required）。
 * ここは書く順だけを守る。素材 → `persona.md`（本文が空でなければ）→ 定義の順に書くので、途中で失敗したディレクトリは `character.json` を持たず、パックとして一覧に出ない。
 */
export function createCharacterPack(
  create: CharacterCreate,
  taken: readonly string[],
  root: string = homeCharacterDir(),
): CharacterPack | undefined {
  const dir = join(root, create.id)
  if (isCharacterPackNameTaken(taken, create.id) || existsSync(dir)) {
    return undefined
  }

  try {
    mkdirSync(dir, { recursive: true })
    const fileNames = writeRequiredPortraits(dir, create.portraits)
    if (fileNames === undefined) {
      discardDir(dir)
      return undefined
    }

    if (create.persona.trim() !== "") {
      writeFileAtomic(join(dir, PERSONA_FILE_NAME), personaWithBody("", create.persona))
    }
    writeFileAtomic(join(dir, CHARACTER_DEFINITION_FILE_NAME), newDefinitionJson(create, fileNames))
    return readCharacterPack(dir, create.id)
  } catch {
    // 作りかけのディレクトリを捨てて、失敗を undefined で返す
    discardDir(dir)
    return undefined
  }
}

/**
 * `remove.pack` で指されたパックのホームの版（`<roots.home>/<name>`）を消し、消して起きたことを返す。
 * `"delete"` なら一覧から消え、`"revert-to-bundled"` なら同梱の版が一覧に戻る。消さないときは undefined:
 *
 * - 一覧（素材を配る・見た目を変えるのと同じ `findCharacterPack` の規則）に無い名前
 * - 使用中のパック（`current`）
 * - 一覧に勝ち残ったのがホームの版ではない（同梱だけ・起動先の `characters/local`・`TSUKUMO_CHARACTER` で指した一覧の外。{@link characterPackRemoval} が `"none"`）
 * - ディスクから消せない
 *
 * 消す先はホームの保存先と一覧の名前から組む（{@link characterPackRemoval} が、一覧のパックの場所がまさにそこだと確かめてある）。
 * 届いた名前はパスに使わない。
 * ホームの版がシンボリックリンクなら消えるのはリンクだけで、指している先は残る（`rmSync` はリンクを辿らない）。
 */
export function deleteCharacterPack(
  current: CharacterPack,
  packs: readonly CharacterPack[],
  remove: CharacterDelete,
  roots: CharacterPackRoots = defaultCharacterPackRoots(),
): Exclude<CharacterPackRemoval, "none"> | undefined {
  const pack = findCharacterPack(current, packs, remove.pack)
  if (pack === undefined || pack.name === current.name) {
    return undefined
  }

  const removal = characterPackRemoval(pack, roots)
  if (removal === "none") {
    return undefined
  }

  try {
    rmSync(join(roots.home, pack.name), { recursive: true })
    return removal
  } catch {
    // 消せなかったことは undefined で返し、呼び出し側が利用者へ拒否として伝える
    return undefined
  }
}

/**
 * ホームにまだ同じ名前のパックが無ければ、書き込む先のパックを丸ごと写す。
 * 人格（`persona.md`）も写す（写し忘れると、次の起動でそのパックの人格が消える）。
 * 素材は配るのと同じ一覧（{@link characterPackFileNames}）で写し、日記の書体のライセンスも写す。
 * ホームのパックへ書くものは、どれも書く前にここを通す。
 * 写し元のディレクトリが消えていれば、作り直さずに投げる（一覧を読んだあとで消されたパックを、空の定義で生き返らせないため）。
 */
export function copyPackOnce(pack: CharacterPack, dir: string): void {
  if (!existsSync(pack.dir)) {
    throw new Error(`キャラクターパックのディレクトリが無い: ${pack.name}`)
  }
  mkdirSync(dir, { recursive: true })
  if (dir === pack.dir || existsSync(join(dir, CHARACTER_DEFINITION_FILE_NAME))) {
    return
  }

  for (const name of [
    CHARACTER_DEFINITION_FILE_NAME,
    PERSONA_FILE_NAME,
    ...characterPackFileNames(pack.definition),
    ...diaryFontLicenseFileNames(pack.definition),
  ]) {
    copyIfExists(join(pack.dir, name), join(dir, name))
  }
}

/** 書き換えの土台。定義がまだ無いパックは空の欄から重ねる。 */
type DefinitionBase = {
  readonly definition?: CharacterDefinition
  readonly fields: DefinitionFields
}

/**
 * 編集1件をディスクに書く。書けたら true、受け付けられなければ false。
 * `character.json` が読めないパックには、人格も含めて何も書かない（読めない中身に1欄を重ねると、ほかの欄が全部消える）。
 */
function applyEdit(dir: string, edit: CharacterEdit): boolean {
  const definitionPath = join(dir, CHARACTER_DEFINITION_FILE_NAME)
  const reading = readCharacterPackDefinition(dir)
  if (reading.kind === "problem") {
    return false
  }
  const base: DefinitionBase = reading.kind === "read" ? reading : { fields: {} }
  const writeDefinition = (fields: DefinitionFields): void => {
    writeFileAtomic(definitionPath, definitionJson(fields))
  }

  switch (edit.kind) {
    case "setAccent":
      writeDefinition(definitionWithAccent(base.fields, edit.target, edit.color))
      return true
    case "clearChatAccent":
      writeDefinition(definitionWithoutChatAccent(base.fields))
      return true
    case "setProfile":
      writeDefinition(
        definitionWithTagline(definitionWithName(base.fields, edit.name), edit.tagline),
      )
      return true
    case "setExpressionLabels":
      writeDefinition(definitionWithExpressionLabels(base.fields, edit.labels))
      return true
    case "setPersona": {
      const personaPath = join(dir, PERSONA_FILE_NAME)
      writeFileAtomic(
        personaPath,
        personaWithBody(readOptionalFile(personaPath) ?? "", edit.persona),
      )
      return true
    }
    case "clearPortrait":
      return applyImageEdit(dir, writeDefinition, base, portraitClearEdit(edit.expression))
    case "setPortrait":
      // 検証は境界（`portraitDataUrlSchema`）で済んでいるので、`parseImage` が undefined を返すのは配線の誤りのときだけ。
      // 型を迂回せずほどくために、もう一度同じ関数を通す。
      return applyImageEdit(
        dir,
        writeDefinition,
        base,
        portraitSetEdit(edit.expression, edit.image),
      )
    case "clearBackground":
      return applyImageEdit(dir, writeDefinition, base, backgroundClearEdit())
    case "setBackground":
      return applyImageEdit(dir, writeDefinition, base, backgroundSetEdit(edit.image))
    case "clearFace":
      return applyImageEdit(dir, writeDefinition, base, faceClearEdit())
    case "setFace":
      return applyImageEdit(dir, writeDefinition, base, faceSetEdit(edit.image))
    case "clearMini":
      return applyImageEdit(dir, writeDefinition, base, miniClearEdit())
    case "setMini":
      return applyImageEdit(dir, writeDefinition, base, miniSetEdit(edit.image))
  }
}

/**
 * 画像の差し替え（`set-*`）と消去（`clear-*`）に共通する手順。
 * ほどく → ファイル名を決める → 上限を確かめる → 前のファイル名を記録する → 書き込む → 定義を書き換える → 参照されなくなった画像を消す。
 * `clear` はほどく・上限確認・書き込みを飛ばす。
 */
function applyImageEdit<Image extends { readonly base64: string; readonly format: string }>(
  dir: string,
  writeDefinition: (fields: DefinitionFields) => void,
  base: DefinitionBase,
  edit: ImageEdit<Image>,
): boolean {
  if (edit.kind === "clear") {
    const previous = edit.previousFileName(base.definition)
    writeDefinition(edit.withoutImage(base.fields))
    removeUnreferencedImage(dir, previous)
    return true
  }

  const image = edit.parseImage(edit.image)
  if (image === undefined) {
    return false
  }

  const fileName = edit.fileName(image)
  if (!withinImageFileLimit(dir, fileName)) {
    return false
  }

  const previous = edit.previousFileName(base.definition)
  writeFileSync(join(dir, fileName), Buffer.from(image.base64, "base64"))
  writeDefinition(edit.withImage(base.fields, fileName))
  removeUnreferencedImage(dir, previous)
  return true
}

/**
 * 差し替え・消去で参照が外れた素材のファイルを消す（書いた先のディレクトリの中の、定義のどこからも参照されていない画像だけ）。
 * 形式を変えて差し替えたときに古い拡張子のファイルが残り続けるのを防ぐ。消せなくてもそのまま続ける。
 * 読み直した定義が読めなければ、参照されているかが分からないので消さない。
 */
function removeUnreferencedImage(dir: string, fileName?: string): void {
  if (fileName === undefined || !isCharacterImageFileName(fileName)) {
    return
  }

  const reading = readCharacterPackDefinition(dir)
  if (reading.kind !== "read" || characterPackFileNames(reading.definition).includes(fileName)) {
    return
  }

  rmSync(join(dir, fileName), { force: true })
}

/**
 * 画像の数の上限を超えないか（背景も同じ数に入る）。
 * 同じ名前を上書きするだけなら増えないので、既にある名前はそのまま通す。
 */
function withinImageFileLimit(dir: string, fileName: string): boolean {
  const existing = readdirSync(dir).filter(isCharacterImageFileName)
  return existing.includes(fileName) || existing.length < MAX_IMAGE_FILES_PER_PACK
}

/** 日記の書体のライセンスは、書体の拡張子を除いた名前に `-OFL.txt` を付けて同じディレクトリに置く。 */
function diaryFontLicenseFileNames(definition?: CharacterDefinition): readonly string[] {
  const font = definition?.diaryFont
  return font === undefined ? [] : [`${font.slice(0, font.lastIndexOf("."))}-OFL.txt`]
}

/**
 * キャラクターの素材として扱ってよいファイル名か。
 * 定義ファイルに書かれた名前も外部由来なので、ディレクトリを跨ぐ名前（`../foo`）はここで落とす（消すのがホームの1階層に閉じる）。
 */
function isCharacterImageFileName(name?: string): name is string {
  return name !== undefined && basename(name) === name && portraitImageMimeType(name) !== undefined
}

/**
 * 新しいパックの必須の1枚を書き、表情ごとのファイル名を返す。
 * ほどけなかったときは undefined（境界で検証済みなので、起きるのは配線の誤りのときだけ）。
 */
function writeRequiredPortraits(
  dir: string,
  portraits: CharacterCreate["portraits"],
): Readonly<Record<RequiredExpression, string>> | undefined {
  const defaultImage = parsePortraitImage(portraits.default)
  if (defaultImage === undefined) {
    return undefined
  }

  const fileNames = {
    default: portraitFileName("default", defaultImage.format),
  }
  writeFileSync(join(dir, fileNames.default), Buffer.from(defaultImage.base64, "base64"))
  return fileNames
}

/** 書きかけのディレクトリを消す（消せなくてもそのまま続ける）。 */
function discardDir(dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true })
  } catch {
    // 消せないだけ。定義ファイルを書く前に諦めているので、パックとしては一覧に出ない。
  }
}

function copyIfExists(from: string, to: string): void {
  try {
    copyFileSync(from, to)
  } catch {
    // 元が無いだけ（人格が無いパック・立ち絵が1枚だけのパック）。写せたものだけで続ける。
  }
}
