// キャラクターパックの一覧（探し先の列挙・同名の勝ち方・落とした名前の警告）と、一覧を画面へ流すイベントの組み立て。

import { readdirSync } from "node:fs"
import { join } from "node:path"

import {
  type CharacterPackEntry,
  type CharacterPackName,
  type CharacterPackPlace,
  parseCharacterPackName,
  toCharacterInfo,
} from "../../../shared/character-pack/character.ts"
import { personaBody } from "../../../shared/character-pack/persona-section.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"
import { characterPackRemoval, isEditableCharacterPack } from "./character-pack-permission.ts"
import {
  type CharacterPack,
  type CharacterPackRoots,
  defaultCharacterPackRoots,
  hasDefinition,
  LOCAL_PACK_NAME,
  localPackDir,
  packFrom,
  readCharacterPackDefinition,
  withCurrentPack,
} from "./character-pack.ts"

/**
 * 一覧の先頭に置くパックの名前。このプロジェクトの顔なので、名前順で後ろに回さない。
 * どの保存先にあっても（ホームで上書きされても）先頭に来る。
 */
const LEADING_PACK_NAME = "tsukumo"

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
 * 配る側の `readCharacterAsset` と同じ規則にしておかないと、一覧に載せた URL が配れなくなる。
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
