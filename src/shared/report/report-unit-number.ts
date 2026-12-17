// 数のカードの値・目標の「数＋単位」の形。カードの達否の読みとサーバーの検査が同じ形を使う。

/** `99.9%`・`500ms`・`312 件` を、名前付きグループ `number`・`unit` に割る。 */
export const UNIT_NUMBER_PATTERN = /^(?<number>-?\d[\d,]*(?:\.\d+)?)\s*(?<unit>\S*)$/u
