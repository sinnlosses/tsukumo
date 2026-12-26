// 本文の字を、数と単位の間で折らない塊とそれ以外に分ける。塊にするのは折り目ができる形（空白を挟む単位・「/時」）だけ。
// 数に続けて書いた単位は文節の中なので塊にしない。

export type NumberUnitPart = {
  readonly kind: "text" | "keep"
  readonly value: string
}

const LATIN_UNIT = String.raw`(?:(?:[KMGTPE]i?B|[kKMGT]?Hz|vCPU|CPU|GPU|[mµn]s|sec|min|[shd]|px|pt|rem|em|fps|rps|kg|km|cm|mm|[gm]|[KMG]|tokens?)(?![A-Za-z])|[%％])`
const COUNTER = String.raw`[件回分秒時日週月年個本枚台行字人円点倍割語種段通つ名度頁冊匹社組箱杯歩色層列問章節版室席戸棟校曲話巻択桁番周案例票便枠区軸群面束手拍式節項類]`
/** 2字以上の単位。1字の単位（`COUNTER`）より先に照らす。 */
const COMPOUND_COUNTER = "営業日|世代|系列|段階|種類|項目|年度|画面|階層|時間|週間"
/** カタカナの語（ページ・トークンなど）は、空白を挟んで数に続けば単位とみなす。序数の「目」も単位に含める。 */
const JAPANESE_UNIT = String.raw`(?:(?:${COMPOUND_COUNTER}|[かカヵヶ箇][所月年国条]|[万億兆]?${COUNTER}|[万億兆]|[\p{Script=Katakana}ー]+)目?)`
const UNIT = `(?:${LATIN_UNIT}|${JAPANESE_UNIT})`
/** 「/時」のように、数か単位の後ろに付く「あたり」。 */
const PER = String.raw`\/(?:[時日月年件回秒分人]|[A-Za-z]{1,4}(?![A-Za-z]))`

const NUMBER_UNIT_PATTERN = new RegExp(
  String.raw`[$¥€]?\d(?:[\d,.]*\d)?(?:[ \u00a0]${UNIT}(?:${PER})?|(?:${UNIT})?${PER})`,
  "gu",
)

/** 分けた字を順につなぐと `text` に戻る。空の字は返さない。 */
export function splitNumberUnits(text: string): readonly NumberUnitPart[] {
  const matches = [...text.matchAll(NUMBER_UNIT_PATTERN)]
  const ends = [0, ...matches.map((match) => match.index + match[0].length)]
  return [
    ...matches.flatMap((match, at): NumberUnitPart[] => [
      { kind: "text", value: text.slice(ends[at], match.index) },
      { kind: "keep", value: match[0] },
    ]),
    { kind: "text", value: text.slice(ends.at(-1)) } satisfies NumberUnitPart,
  ].filter((part) => part.value !== "")
}
