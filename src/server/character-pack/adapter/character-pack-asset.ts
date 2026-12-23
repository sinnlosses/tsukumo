// キャラクターパックの素材を配る。
// 素材の中身（SVG・画像のバイト列）は `SessionState` にも `character-changed` イベントにも乗せない。
// ブラウザは `/character/<pack>/<file>` から取りに行く。

import { join } from "node:path"

import {
  type CharacterAssetLocation,
  portraitImageMimeType,
} from "../../../shared/character-pack/character-asset.ts"
import { diaryFontMimeType } from "../../../shared/character-pack/character-diary-font.ts"
import type { CharacterPackName } from "../../../shared/character-pack/character.ts"
import { readOptionalBinaryFile } from "../../adapter/lib/optional-file.ts"
import { type CharacterPack, characterPackFileNames, withCurrentPack } from "./character-pack.ts"

type CharacterAssetFile = {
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

function characterAssetContentType(fileName: string): string | undefined {
  // 立ち絵・背景の拡張子でなければ、日記の書体（woff2 / woff / ttf / otf）かどうかを見る。
  return portraitImageMimeType(fileName) ?? diaryFontMimeType(fileName)
}
