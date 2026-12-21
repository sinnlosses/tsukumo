// 格子のマス1つ。頭に番号・部屋の名前・作業ツリー名とボタンを置き、下に部屋のページを描く。
// 全面に広げても同じ iframe を置き直さずに使うので、どのマスも表示によらず描き続け、置き方は `data-shown` で CSS が決める。

import type { ReactElement } from "react"

import { Button } from "../../../../ui/button/button.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import type { HubRoom } from "../../domain/hub-snapshot.ts"
import styles from "./room-cell.module.css"

/** 外の部屋で、ハブがタブを前に出せるときだけ `shown`。 */
export type RoomCellBringToFront =
  | { readonly kind: "none" }
  | {
      readonly kind: "shown"
      readonly sending: boolean
      /** 前に出せなかった理由。出せた・まだ押していないときは持たない。 */
      readonly reason?: string
      readonly onBring: () => void
    }

export type RoomCellProps = {
  readonly room: HubRoom
  /** `behind` は別の部屋を全面に広げているあいだで、見えないまま描き続ける。 */
  readonly shown: "grid" | "full" | "behind"
  readonly bringToFront: RoomCellBringToFront
  readonly onExpand: () => void
  readonly onCollapse: () => void
}

export function RoomCell(props: RoomCellProps): ReactElement {
  const { room, bringToFront } = props
  return (
    <section className={styles.room} data-shown={props.shown} aria-label={room.name}>
      <div className={styles["room-head"]}>
        <span className={styles["room-number"]}>{room.number}</span>
        <div className={styles["room-title"]} title={room.detail}>
          <Text
            element="h2"
            size="label"
            tone="ink"
            weight="semibold"
            className={styles["room-name"]}
          >
            {room.name}
          </Text>
          {room.place !== "" && (
            <Text
              element="span"
              size="label"
              tone="ink-quiet"
              weight="normal"
              className={styles["room-place"]}
            >
              {room.place}
            </Text>
          )}
        </div>
        {bringToFront.kind === "shown" && (
          <>
            {bringToFront.reason !== undefined && (
              <span role="status">
                <Text
                  element="span"
                  size="label"
                  tone="state-warn"
                  weight="normal"
                  className={styles["room-note"]}
                >
                  {bringToFront.reason}
                </Text>
              </span>
            )}
            <Button
              variant="ghost"
              size="label"
              pressed="none"
              disabled={bringToFront.sending}
              disclosure={{ kind: "none" }}
              className={styles["room-action"]}
              onClick={bringToFront.onBring}
            >
              元のタブへ
            </Button>
          </>
        )}
        {props.shown === "grid" && (
          <Button
            variant="ghost"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            className={styles["room-action"]}
            onClick={props.onExpand}
          >
            全面に広げる
          </Button>
        )}
        {props.shown === "full" && (
          <Button
            variant="ghost"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            className={styles["room-action"]}
            onClick={props.onCollapse}
          >
            一覧に戻る
          </Button>
        )}
      </div>
      <div className={styles["room-frame"]}>
        {/* oxlint-disable-next-line react/iframe-missing-sandbox -- 部屋は別のオリジンで動く tsukumo の画面そのもので、スクリプト・保存・フォーム・新しいタブ・ダウンロードを使う */}
        <iframe className={styles["room-page"]} src={room.url} title={room.name} />
      </div>
    </section>
  )
}
