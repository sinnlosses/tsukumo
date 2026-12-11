// パックのキャラクターの顔を丸く切り抜いて出す部品。
//
// 押せない絵で、表情では変わらない1枚（`CharacterInfo.face`）。
// 顔が無い・読めないときは呼び出し側の `blank` を出し、省けば何も描かない。
// `mini` や立ち絵から切り抜いて代わりにすることはしない。
//
// 領域固有の見た目は持たない。大きさ・丸の地の色は呼び出し側が `className` で決める。

import type { ReactElement } from "react"

import { useReadableImage } from "../../hooks/use-readable-image.ts"

type CharacterFaceProps = {
  /** `/character/<pack>/<file>` の URL。無ければ顔を出さない。 */
  readonly url?: string
  /** 読み上げに渡す名前（パックの `name`）。定義が届く前は顔の URL も無いので、省略できる。 */
  readonly alt?: string
  readonly className: string
  /** 顔が無い・読めないときに代わりに出すもの。 */
  readonly blank?: ReactElement
}

export function CharacterFace(props: CharacterFaceProps): ReactElement | undefined {
  const { src, onError } = useReadableImage(props.url === undefined ? [] : [props.url])
  if (src === undefined) {
    return props.blank
  }

  return <img className={props.className} src={src} alt={props.alt} onError={onError} />
}
