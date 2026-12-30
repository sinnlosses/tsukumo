// 画像の無い相手を、名前の頭の1字で示す 28px の円。中身は Astryx の `Avatar`。
// Astryx は空白を含む名前から2字を取るので、1字だけを渡し、読み上げの名前は別に渡す。

import { Avatar as AstryxAvatar } from "@astryxdesign/core/Avatar"
import type { ReactElement } from "react"

export type AvatarProps = {
  readonly name: string
}

export function Avatar(props: AvatarProps): ReactElement {
  const [initial = ""] = props.name
  return <AstryxAvatar name={initial} alt={props.name} size={28} tooltip={false} />
}
