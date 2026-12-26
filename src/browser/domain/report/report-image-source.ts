// 画像の部品（`image`）の画像の取り出し元と、`src`・寸法・代替テキストの決め方。

import {
  reportImagePath,
  type ReportImageSize,
  type UnshelvedImage,
} from "../../../shared/report/report-image.ts"
import {
  type ArchivedReportImage,
  reportArchiveImagePath,
  type ReportArchiveId,
} from "../../../shared/session/report-archive.ts"

/**
 * `image` の塊の画像をどこから読むか。
 * `shelved` は描いた `report` の呼び出しの id で棚を引く。`sizes` はサーバが格納先に置いたときに測れた画像の寸法で、無いパスの画像は寸法を付けない。
 * `unshelved` はサーバが格納先に置けなかった・寸法を測れなかったパスと原因で、その画像は `src` を付けず最初から「出せない」の札になる。
 * `archived` は保存した最終レポートの1件で、`images` は保存先に写した画像。写していないパスの画像は「出せない」の札になる。
 * `none` は格納先に置いていない本文で、画像は「出せない」の札になる。
 * `pending` は書いている途中の本文。格納先に置くのは書き終えたあとなので、画像は「書き終えると出る」の札になる。
 */
export type ReportImageSource =
  | {
      readonly kind: "shelved"
      readonly toolUseId: string
      readonly sizes: readonly ReportImageSize[]
      readonly unshelved: readonly UnshelvedImage[]
    }
  | {
      readonly kind: "archived"
      readonly id: ReportArchiveId
      readonly images: readonly ArchivedReportImage[]
      readonly unshelved: readonly UnshelvedImage[]
    }
  | { readonly kind: "none" }
  | { readonly kind: "pending" }

/**
 * 画像の `src` と、分かれば画素の寸法。格納先に置いていない本文・書いている途中の本文・格納先に置けなかったパスは `src` を持たない（描く側が札にする）。
 * `failure` は札に出すパスと原因で、書いている途中の本文には付けない。
 */
export function reportImageProps(
  imageSource: ReportImageSource,
  path: string,
): {
  readonly src?: string
  readonly size?: { readonly width: number; readonly height: number }
  readonly failure?: UnshelvedImage
} {
  if (imageSource.kind === "pending") {
    return {}
  }
  if (imageSource.kind === "none") {
    return { failure: { path, cause: "released" } }
  }
  const failure = imageSource.unshelved.find((candidate) => candidate.path === path)
  if (failure !== undefined) {
    return { failure }
  }
  if (imageSource.kind === "archived") {
    const copy = imageSource.images.find((candidate) => candidate.path === path)
    return copy === undefined
      ? { failure: { path, cause: "released" } }
      : {
          src: reportArchiveImagePath(imageSource.id, copy.file),
          size: { width: copy.width, height: copy.height },
        }
  }
  const size = imageSource.sizes.find((candidate) => candidate.path === path)
  return {
    src: reportImagePath(imageSource.toolUseId, path),
    size: size === undefined ? undefined : { width: size.width, height: size.height },
  }
}

/** `image` の代替テキスト。題があれば空（題の行が図の名前になり、同じ字を二度読ませない）、題が空なら「画面の画像」。 */
export function pictureAltOf(caption: string): string {
  return caption.trim() === "" ? "画面の画像" : ""
}
