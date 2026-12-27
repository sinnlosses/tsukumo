// どのキャラクターパックを出すかの判断だけ。ここは渡された一覧を名前で引くだけで、パックの中身も一覧の作り方も知らない。
//
// 名前で引くのは、名前をパスとして組み立てないため。一覧に無い名前は必ず既定へ落ちる。

import type { CharacterPackName } from "../../../shared/character-pack/character.ts"

/** 名前で選べるもの。選ぶのに要る一片だけを見る。 */
export type NamedCharacterPack = { readonly name: string }

/**
 * これから起こすパックの決め方。
 * 「画面から選ばれた名前」と「起こし直しに使ういま出しているパック」を1つの欄で兼ねると、モードを切り替えただけの起こし直しでも覚えた値が書き換わる。
 */
export type CharacterSelection =
  /** 起動時の初期パック（順位は {@link selectInitialCharacterPack}）。 */
  | { readonly by: "initial" }
  /** 画面から選ばれた名前。覚えるのはこれだけ（`writeRememberedCharacter`）。 */
  | { readonly by: "name"; readonly name: CharacterPackName }
  /** いま出しているパックのまま起こし直す（モードの切り替え）。名前は運ばない。 */
  | { readonly by: "current" }
  /** 保存したレジストリの行の名前。覚えない。無い名前は初期パックへ落ちる。 */
  | { readonly by: "restored"; readonly name?: CharacterPackName }

/** 起動時の初期パックを決めるのに要るもの。 */
export type InitialCharacterPackOptions<Pack extends NamedCharacterPack> =
  /** その回の指定（`TSUKUMO_CHARACTER`）から呼ぶ側が決めたパック。覚えた値は読まない。 */
  | { readonly by: "specified"; readonly pack: Pack }
  | {
      readonly by: "remembered-or-default"
      /** いま選べるパックの一覧。 */
      readonly packs: readonly Pack[]
      /** どれにも当たらなかったときのパック（呼ぶ側が既定の名前から決めたもの）。 */
      readonly fallback: Pack
      /** 前回に画面から選んで覚えたパックの名前を読む。 */
      readonly readRemembered: () => string | undefined
    }

/**
 * 起動時の初期パック。優先順位は その回の指定（`TSUKUMO_CHARACTER`）> 覚えた値 > 同梱の既定。
 * 指定があるときは覚えた値を読みに行かない。
 * 覚えた値への書き込みはここの持ち分ではない（書くのは画面から選んだときだけ）。
 */
export function selectInitialCharacterPack<Pack extends NamedCharacterPack>(
  options: InitialCharacterPackOptions<Pack>,
): Pack {
  return options.by === "specified"
    ? options.pack
    : selectCharacterPack(options.packs, options.fallback, options.readRemembered())
}

/**
 * 一覧から名前でパックを引く。知らない名前は既定へ落ちる。
 * 画面から届いた名前も、覚えた値も、一覧に無ければ同じ扱い。
 */
export function selectCharacterPack<Pack extends NamedCharacterPack>(
  packs: readonly Pack[],
  fallback: Pack,
  name?: string,
): Pack {
  return packs.find((pack) => pack.name === name) ?? fallback
}
