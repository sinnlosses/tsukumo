// キャラビューの3つの席に置いたアイテム。飾りなので読み上げず、押せない。
// 左下・右下は立ち絵を基準に置くので、立ち絵が無いときは出さない。

import type { ReactElement } from "react"

import type { FaceAt } from "../../../../../../shared/character-pack/character-definition.ts"
import type { ItemInfo, ItemSeatMap, SeatKey } from "../../../../../../shared/item/item.ts"
import styles from "./character-view.module.css"
import { topLeftSeatYields } from "./domain/phone-seat.ts"

type ItemSeatsProps = {
  readonly seats: ItemSeatMap
  readonly portraitShown: boolean
}

const SEATS_BELOW_PORTRAIT: readonly SeatKey[] = ["belowLeft", "belowRight"]

export function ItemSeats({ seats, portraitShown }: ItemSeatsProps): ReactElement {
  return (
    <div className={styles["item-seats"]}>
      <Seat seat="topLeft" item={seats.topLeft} />
      {portraitShown &&
        SEATS_BELOW_PORTRAIT.map((seat) => <Seat key={seat} seat={seat} item={seats[seat]} />)}
    </div>
  )
}

type PhoneItemSeatsProps = {
  readonly seats: ItemSeatMap
  readonly faceAt?: FaceAt
}

/** 狭い画面の立ち絵の箱の中に縮めて置く3席。左上は顔に重なるパックでは出さない。 */
export function PhoneItemSeats({ seats, faceAt }: PhoneItemSeatsProps): ReactElement {
  return (
    <div className={styles["phone-seats"]}>
      {!topLeftSeatYields(faceAt) && <Seat seat="topLeft" item={seats.topLeft} phone />}
      {SEATS_BELOW_PORTRAIT.map((seat) => (
        <Seat key={seat} seat={seat} item={seats[seat]} phone />
      ))}
    </div>
  )
}

function Seat({
  seat,
  item,
  phone = false,
}: {
  readonly seat: SeatKey
  readonly item?: ItemInfo
  readonly phone?: boolean
}): ReactElement | undefined {
  if (item === undefined) {
    return undefined
  }
  return (
    <img
      className={styles[phone ? "phone-seat" : "seat"]}
      {...{ [phone ? "data-phone-seat" : "data-seat"]: seat }}
      src={item.url}
      alt=""
      aria-hidden="true"
    />
  )
}
