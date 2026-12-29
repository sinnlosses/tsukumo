// 前後の画像を「並べる」ときに、横に並べるか縦に積むかを、原寸と器の幅から決める。

export type NaturalSize = { readonly width: number; readonly height: number }

export type NaturalSizes = { readonly before?: NaturalSize; readonly after?: NaturalSize }

/** 横に並べたときに画像の幅にならない分（px）。間の矢印と2つの隙間、2つの側の箱の内側の余白と枠。 */
const SIDE_BY_SIDE_OVERHEAD = 96

/**
 * 横に並べるとどちらかの画像が原寸の半分より小さくなるなら積む（積むと器の幅を使えるので大きくなる）。
 * 縦長の画像を含む対は積むと縦に伸びすぎるので並べる。幅が測れていない（0）・寸法が分からないあいだは並べる。
 */
export function stacksComparedImages(sizes: NaturalSizes, containerWidth: number): boolean {
  const known = [sizes.before, sizes.after].filter((size) => size !== undefined)
  if (containerWidth <= 0 || known.some((size) => size.height > size.width)) {
    return false
  }
  const sideWidth = (containerWidth - SIDE_BY_SIDE_OVERHEAD) / 2
  return known.some((size) => sideWidth < size.width / 2)
}
