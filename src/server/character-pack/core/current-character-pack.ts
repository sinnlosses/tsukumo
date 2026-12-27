// いま出しているキャラクターパックと、切り替えの選択肢の持ち主。
// 切り替えと画面からの編集で入れ替わるので、可変なのはこのファイルの中だけにする。
// 呼ぶ側は「いま出しているもの」を関数越しに引くだけで、いつ入れ替わったかを知らなくてよい。
// パックの読み書きと雑談の記録の破棄は、外の世界の口として options で受ける。

import type {
  CharacterPackName,
  CharacterPackRemoval,
} from "../../../shared/character-pack/character.ts"
import type {
  CharacterCreate,
  CharacterDelete,
  CharacterEdit,
} from "../../../shared/contract/character-pack.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"
import type { CharacterSource } from "../../core/config.ts"
import {
  type CharacterSelection,
  type NamedCharacterPack,
  selectCharacterPack,
  selectInitialCharacterPack,
} from "./character-selection.ts"

export type CurrentCharacterPackOptions<Pack extends NamedCharacterPack> = {
  /** `directory` のときは覚えた値を読まない。 */
  readonly source: CharacterSource
  /** 起動の指定（`TSUKUMO_CHARACTER`）か同梱の既定から読んだパック。 */
  readonly startupPack: Pack
  readonly listPacks: () => readonly Pack[]
  /** 前回に画面から選んで覚えたパックの名前。組み立てのときに1回だけ呼ぶ。 */
  readonly readRemembered: () => string | undefined
  readonly toEvent: (current: Pack, packs: readonly Pack[]) => SessionEvent
  /** `edit.pack` のパックへ編集1件を書き、書けたパックを返す。受け付けなければ undefined。 */
  readonly editPack: (
    current: Pack,
    packs: readonly Pack[],
    edit: CharacterEdit,
  ) => Pack | undefined
  /** 新しいパックを作る。`taken`（書く直前に読み直した一覧の名前）と名前がぶつかる・作れないときは undefined。 */
  readonly createPack: (create: CharacterCreate, taken: readonly string[]) => Pack | undefined
  /** `remove.pack` のホームの版を消し、消して起きたことを返す。消さないときは undefined。 */
  readonly deletePack: (
    current: Pack,
    packs: readonly Pack[],
    remove: CharacterDelete,
  ) => Exclude<CharacterPackRemoval, "none"> | undefined
  readonly discardChatSummary: (name: CharacterPackName) => void
  readonly discardChatArchive: (name: CharacterPackName) => void
}

export type CurrentCharacterPack<Pack extends NamedCharacterPack> = {
  readonly current: () => Pack
  /**
   * 最後に {@link CurrentCharacterPack.event} で画面へ配った一覧。素材を配るときはこれと突き合わせる。
   * 編集・作成・削除は書く直前に読み直した一覧で判断し、その一覧はここに残さない（受け付けなかった回に、配っていない一覧と突き合わせないため）。
   */
  readonly packs: () => readonly Pack[]
  /**
   * いま出しているパックと全パックの一覧を画面へ流す形（`character-changed`）。
   * 呼ぶたびにパックの一覧を読み直すので、パックを変えた・作った・消したあとはこれを返せば一覧も配り直される。
   */
  readonly event: () => SessionEvent
  /**
   * これから起こすパックへ持ち替える（決め方は {@link CharacterSelection}）。
   * 画面から届いた知らない名前は既定へ落ちる。
   */
  readonly choose: (selection: CharacterSelection) => Pack
  /**
   * 画面から届いた立ち絵・差し色・背景を `edit.pack` のパックへ書き込み、一覧ごと流し直す `character-changed` を返す（受け付けられなければ undefined）。
   * 使用中のパックなら書けたパックにそのまま持ち替えるので、そのパックの素材もこのあと書いた先から配る。
   * 使用中以外は持ち替えない（一覧を読み直すだけで、使用中の姿は変わらない）。
   */
  readonly applyEdit: (edit: CharacterEdit) => SessionEvent | undefined
  /**
   * 画面から届いた新しいパックを作り、選択肢の増えた `character-changed` を返す（作れなければ undefined）。
   * いま出しているパックは持ち替えない。
   * 作るだけでは切り替えず、`<select>` から選んだときに起こし直す。
   */
  readonly applyCreate: (create: CharacterCreate) => SessionEvent | undefined
  /**
   * 画面から指されたパックのホームの版を消し、選択肢の減った（同梱に戻ったものは同梱の姿の）`character-changed` を返す。
   * 消せなければ undefined。使用中は消さないので、いま出しているパックは持ち替えない。
   * 一覧から名前ごと消えたときだけ、そのパックのあらすじと会話のアーカイブも消す（同じ名前で作り直したパックが古い記録を拾わないため）。
   * 同梱に戻っただけなら同じキャラクターが続くので残す。
   */
  readonly applyDelete: (remove: CharacterDelete) => SessionEvent | undefined
}

/**
 * 起動時の初期パックを決め、以降の持ち回りを引き受ける。
 * 画面から立ち絵を変えるとホーム（`~/.tsukumo/characters/`）にパックが現れるので、`character-changed` を組むたびに一覧を引き直す。
 */
export function createCurrentCharacterPack<Pack extends NamedCharacterPack>(
  options: CurrentCharacterPackOptions<Pack>,
): CurrentCharacterPack<Pack> {
  const { startupPack } = options
  const findPacks = (): readonly Pack[] => {
    const found = options.listPacks()
    // 起動のパックが一覧に無いとき（`TSUKUMO_CHARACTER` で別の場所を指したとき）も選択肢に足す
    // （いま出しているものが `<select>` に無いと、選択の表示がずれる）。
    return found.some((pack) => pack.name === startupPack.name) ? found : [...found, startupPack]
  }
  let packs = findPacks()

  // startupPack をそのまま出すと、一覧にあるホームの写しを同梱の版で置き換えて配ってしまう。
  const fallbackPack = (): Pack =>
    packs.find((pack) => pack.name === startupPack.name) ?? startupPack

  const initialPack = selectInitialCharacterPack(
    options.source.kind === "bundled"
      ? {
          by: "remembered-or-default",
          packs,
          fallback: fallbackPack(),
          readRemembered: options.readRemembered,
        }
      : { by: "specified", pack: fallbackPack() },
  )
  let current = initialPack

  // 一覧を読み直してから組む。画面に配った一覧と、素材を配るときに突き合わせる一覧を
  // 同じものにするため（配った URL が 404 にならない）。
  const event = (): SessionEvent => {
    packs = findPacks()
    return options.toEvent(current, packs)
  }

  // 「画面から選ばれた名前」と「いま出しているパックのまま」を分けて受ける。
  // 分けないと、モードを切り替えただけの起こし直しが名前として届く。
  const chosen = (selection: CharacterSelection): Pack => {
    switch (selection.by) {
      case "initial":
        return initialPack
      case "name":
        return selectCharacterPack(packs, fallbackPack(), selection.name)
      case "current":
        return current
      case "restored":
        return selectCharacterPack(packs, initialPack, selection.name)
    }
  }

  return {
    current: () => current,
    packs: () => packs,
    event,
    choose: (selection) => {
      current = chosen(selection)
      return current
    },
    applyEdit: (edit) => {
      const edited = options.editPack(current, findPacks(), edit)
      if (edited === undefined) {
        return undefined
      }
      if (edited.name === current.name) {
        current = edited
      }
      return event()
    },
    applyCreate: (create) => {
      const created = options.createPack(
        create,
        findPacks().map((pack) => pack.name),
      )
      if (created === undefined) {
        return undefined
      }
      return event()
    },
    applyDelete: (remove) => {
      const removal = options.deletePack(current, findPacks(), remove)
      if (removal === undefined) {
        return undefined
      }
      if (removal === "delete") {
        options.discardChatSummary(remove.pack)
        options.discardChatArchive(remove.pack)
      }
      return event()
    },
  }
}
