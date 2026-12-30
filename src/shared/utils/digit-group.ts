// 数の字の桁区切り。

/** 数の字の整数部だけを 3 桁ごとに `,` で区切る。小数の桁と指数表記の後ろは変えない。 */
export function groupDigits(text: string): string {
  return text.replace(
    /^(-?)(\d+)/u,
    (_, sign: string, integer: string) => sign + integer.replace(/\B(?=(\d{3})+$)/gu, ","),
  )
}
