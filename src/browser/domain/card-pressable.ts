// 押すと入力欄に下書きが入るカード（区画「次の一手」・お願いの選択肢の札）が、いま押せるか。

import { LINK_LOST_TITLE } from "./link-lost-title.ts"

export type Pressable =
  | { readonly kind: "pressable" }
  | { readonly kind: "blocked"; readonly reason: string }

/** 切断・終了のあいだは、カードを押せない形にする。 */
export function pressableOf(linkLost: boolean, endedReason?: string): Pressable {
  if (linkLost) {
    return { kind: "blocked", reason: LINK_LOST_TITLE }
  }
  if (endedReason !== undefined) {
    return { kind: "blocked", reason: "会話が終了しました" }
  }
  return { kind: "pressable" }
}
