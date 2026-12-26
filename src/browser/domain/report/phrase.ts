// 日本語を含む字を、途中で折らない塊（文節の近似）に分ける。
// 本文の描画（塊の境目に `wbr`）・キャンバス・行数の見積もりが同じ塊を使う。
// ブラウザの `word-break: auto-phrase` は語の中で区切ること（「架｜空」）があるので、本文の折り目には使わない。

import { splitNumberUnits, type NumberUnitPart } from "./number-unit.ts"

export type PhrasePiece = NumberUnitPart | { readonly kind: "break" }

const SEGMENTER = new Intl.Segmenter("ja", { granularity: "word" })
/** 前の語に続けて、行頭に置かない字（付属語のひらがな・接尾の「的」・閉じ側の約物と記号）。 */
const TRAILING_SEGMENT = /^(?:[\p{Script=Hiragana}ー、。！？」』）】)\]%％・：；…＋／]+|的)$/u
const HALF_WIDTH_SEGMENT = /^[!-ÿ]+$/u
/** 漢字1字の連用形の送り仮名。助詞にもなる「に・て・で・へ」は除く。 */
const CONJUNCTIVE_KANA = "[きぎしじちびみりえけげせぜねべぺめれ]"
/** 漢字1字の連用形で終わる塊（「繋ぎ」「並べ」）。辞書が割る複合動詞を、次の漢字につなぐ。 */
const CONJUNCTIVE_STEM = new RegExp(
  String.raw`^[([「『（【]*\p{Script=Han}${CONJUNCTIVE_KANA}$`,
  "u",
)
/** 連用形に付く接尾の「方」（「並べ方」）。 */
const CONJUNCTIVE_END = new RegExp(String.raw`\p{Script=Han}${CONJUNCTIVE_KANA}$`, "u")
/** 序数の「目」が付く、数と助数詞（「2つ」「1週間」）。 */
const COUNTED =
  /[\d０-９一二三四五六七八九十百何幾](?:つ|週間|時間|[かカヵヶ箇]?\p{Script=Han}|[\p{Script=Katakana}ー]+)$/u

/** 順につなぐと `text` に戻る塊の並び。空白は単独の塊。数と単位は1つの塊の中に収まる。 */
export function phrasesOf(text: string): readonly string[] {
  return phrasePartsOf(text).map((phrase) => phrase.map((part) => part.value).join(""))
}

/**
 * 描く順の並び。`break` は折ってよい塊の境目（空白の前後はブラウザが折れるので置かない）。
 * `keep` は中で折らない数と単位で、続く `text` はまとめて1つにする。
 */
export function phrasePiecesOf(text: string): readonly PhrasePiece[] {
  const phrases = phrasePartsOf(text)
  const pieces = phrases.flatMap((phrase, at): readonly PhrasePiece[] => {
    const previous = phrases[at - 1]
    const breaks = previous !== undefined && !isBlank(previous) && !isBlank(phrase)
    return breaks ? [{ kind: "break" }, ...phrase] : phrase
  })
  return pieces.reduce<readonly PhrasePiece[]>((merged, piece) => {
    const last = merged.at(-1)
    return last?.kind === "text" && piece.kind === "text"
      ? [...merged.slice(0, -1), { kind: "text", value: last.value + piece.value }]
      : [...merged, piece]
  }, [])
}

function phrasePartsOf(text: string): readonly (readonly NumberUnitPart[])[] {
  const segments = splitNumberUnits(text).flatMap((part): readonly NumberUnitPart[] =>
    part.kind === "keep"
      ? [part]
      : [...SEGMENTER.segment(part.value)].map(({ segment }) => ({ kind: "text", value: segment })),
  )
  return segments.reduce<readonly (readonly NumberUnitPart[])[]>((phrases, part) => {
    const previous = phrases.at(-1)
    return previous !== undefined && joins(previous.map((p) => p.value).join(""), part.value)
      ? [...phrases.slice(0, -1), [...previous, part]]
      : [...phrases, [part]]
  }, [])
}

function joins(previous: string, segment: string): boolean {
  if (previous.trim() === "" || segment.trim() === "") return false
  return (
    TRAILING_SEGMENT.test(segment) ||
    /[([「『（【]$/u.test(previous) ||
    /\d$/u.test(previous) ||
    (HALF_WIDTH_SEGMENT.test(segment) && /[!-ÿ]$/u.test(previous)) ||
    // 辞書が割る漢語（「約｜物」「担当｜者」「丸｜括弧」）は、1字の側をつなぐ。
    (/^\p{Script=Han}$/u.test(segment) && /\p{Script=Han}$/u.test(previous)) ||
    (/^[([「『（【]*\p{Script=Han}$/u.test(previous) && /^\p{Script=Han}/u.test(segment)) ||
    // 辞書が割る複合動詞（「繋ぎ｜直し」「並べ｜替え」）。
    (CONJUNCTIVE_STEM.test(previous) && /^\p{Script=Han}/u.test(segment)) ||
    (segment === "方" && CONJUNCTIVE_END.test(previous)) ||
    // 序数（「2つ｜目」「第｜2章」）と「その一」。
    (segment === "目" && COUNTED.test(previous)) ||
    (previous.endsWith("第") && /^[\d０-９一二三四五六七八九十百]/u.test(segment)) ||
    (previous.endsWith("その") && /^[一二三四五六七八九十]$/u.test(segment))
  )
}

function isBlank(phrase: readonly NumberUnitPart[]): boolean {
  return phrase.every((part) => part.value.trim() === "")
}
