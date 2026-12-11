// 選ばれた・落とされた画像のファイルを取り出し、上限の内なら data URL に読む。

import { readDataUrl } from "../../../../utils/data-url.ts"

/** ファイル1つを読んだ結果。 */
export type PickedImageReading =
  | { readonly kind: "read"; readonly image: string }
  | { readonly kind: "too-large" }
  | { readonly kind: "unreadable" }

/**
 * 選ばれたファイルを取り出す。同じファイルをもう一度選べるように `value` を戻す
 * （戻さないと `change` が起きない）。
 */
export function takePickedFile(input: HTMLInputElement): File | undefined {
  const file = input.files?.[0]
  input.value = ""
  return file
}

/**
 * ファイル1つを data URL に読む（中身の検証はサーバ側）。
 * `maxBytes` を超えるファイルは読まずに断る（比べ方はサーバがデコード後のバイト数で断る境目にそろえる）。
 */
export async function readPickedImage(file: File, maxBytes: number): Promise<PickedImageReading> {
  if (file.size > maxBytes) {
    return { kind: "too-large" }
  }
  const image = await readDataUrl(file)
  return image === undefined ? { kind: "unreadable" } : { kind: "read", image }
}
