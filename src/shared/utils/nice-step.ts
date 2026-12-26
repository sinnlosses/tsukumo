// 目盛りや階級の境目を切りのよい値に乗せる丸め。

/** 刻みを 1・2・5 の 10 の冪倍に切り上げる。 */
export function niceStep(raw: number): number {
  const exponent = 10 ** Math.floor(Math.log10(raw))
  const fraction = raw / exponent
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10
  return nice * exponent
}

/** 刻みの倍数に出る浮動小数点の端数（`0.30000000000000004`）を落とす。 */
export function roundedTick(value: number): number {
  return Number(value.toPrecision(12))
}
