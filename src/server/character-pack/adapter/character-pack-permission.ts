// キャラクターパックを画面から変えてよいか・消すと何が起きるかの判断。

import { join } from "node:path"

import type { CharacterPackRemoval } from "../../../shared/character-pack/character.ts"
import {
  type CharacterPack,
  type CharacterPackRoots,
  hasDefinition,
  LOCAL_PACK_NAME,
  localPackDir,
} from "./character-pack.ts"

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
