// 部屋の名前。セッションレジストリの番号1つ＝部屋1つ。
//
// 印（セッションの目印）は番号のままで、名前は画面のためだけのもの。
// 名前を鍵に使わないので、語彙を入れ替えても過去のセッションは迷子にならない。
//
// 部屋はキャラクターを入れ替えても変わらない「加えた場所」で、キャラクターの持ち物ではないのでコード側に置く。

import type { SessionSlot } from "../../shared/session/session-slot.ts"

/** 部屋の名前に使う色の名前。並び順がそのまま番号の並びで、先頭が 1 番。 */
const ROOM_COLORS = [
  "空色",
  "若葉",
  "菜の花",
  "夕焼け",
  "藍",
  "藤",
  "朱",
  "灰",
  "若草",
  "海",
  "桜",
  "墨",
] satisfies readonly string[]

/** 部屋の名前の結び（「空色」＋これ）。 */
const ROOM_SUFFIX = "の間"

/** 番号に割り当たった部屋の名前。名前が尽きる 13 番から先は、番号をそのまま名乗る。 */
export function roomName(slot: SessionSlot): string {
  const color = ROOM_COLORS[slot - 1]
  return color === undefined ? String(slot) : `${color}${ROOM_SUFFIX}`
}
