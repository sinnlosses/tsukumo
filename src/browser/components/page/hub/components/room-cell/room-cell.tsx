// 格子のマス1つ。頭に番号とボタン（格子では部屋の名前・作業ツリー名も）を置き、下に部屋のページを描く。
// 一覧・全面に入っても同じ iframe を置き直さずに使うので、どのマスも表示によらず描き続け、置き方は `data-shown` で CSS が決める。

import type { ReactElement, RefCallback } from "react"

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
  /** `list` は一覧の右の区画、`full` は窓いっぱい。`behind` は別の部屋を開いているあいだで、見えないまま描き続ける。 */
  readonly shown: "grid" | "list" | "full" | "behind"
  readonly bringToFront: RoomCellBringToFront
  readonly frameRef: RefCallback<HTMLIFrameElement>
  readonly onOpen: () => void
  readonly onExpand: () => void
  readonly onCollapse: () => void
}

/** 表示ごとの頭。`showsName` は番号の右に部屋の名前と作業ツリー名を出すか。 */
const HEAD_BY_SHOWN = {
  grid: { showsName: true, label: "開く", action: "onOpen" },
  list: { showsName: false, label: "全面に広げる", action: "onExpand" },
  full: { showsName: false, label: "一覧に戻る", action: "onCollapse" },
} as const satisfies Record<
  Exclude<RoomCellProps["shown"], "behind">,
  {
    readonly showsName: boolean
    readonly label: string
    readonly action: "onOpen" | "onExpand" | "onCollapse"
  }
>

export function RoomCell(props: RoomCellProps): ReactElement {
  // `ref` に渡す値は props から取り出して渡す。React Compiler は `props.frameRef` を `ref` に渡すと props の全体を ref と見なし、ほかの欄を描画中に読むのを拒む。
  const { room, shown, bringToFront, frameRef, onOpen, onExpand, onCollapse } = props
  const actions = { onOpen, onExpand, onCollapse }
  const head = shown === "behind" ? undefined : HEAD_BY_SHOWN[shown]
  return (
    <section className={styles.room} data-shown={shown} aria-label={room.name}>
      <div className={styles["room-head"]}>
        <span className={styles["room-number"]}>{room.number}</span>
        {head !== undefined && head.showsName && (
          <Text
            element="h2"
            size="label"
            tone="ink"
            weight="semibold"
            className={styles["room-title"]}
          >
            <Button
              variant="text-link"
              size="label"
              pressed="none"
              disabled={false}
              disclosure={{ kind: "none" }}
              ariaLabel={room.place === "" ? room.name : `${room.name} ${room.place}`}
              title={room.detail}
              className={styles["room-open"]}
              onClick={onOpen}
            >
              <span className={styles["room-open-line"]}>
                <span className={styles["room-name"]}>{room.name}</span>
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
              </span>
            </Button>
          </Text>
        )}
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
        {head !== undefined && (
          <Button
            variant="ghost"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            className={styles["room-action"]}
            onClick={actions[head.action]}
          >
            {head.label}
          </Button>
        )}
      </div>
      <div className={styles["room-frame"]}>
        {/* oxlint-disable-next-line react/iframe-missing-sandbox -- 部屋は別のオリジンで動く tsukumo の画面そのもので、スクリプト・保存・フォーム・新しいタブ・ダウンロードを使う */}
        <iframe ref={frameRef} className={styles["room-page"]} src={room.url} title={room.name} />
      </div>
    </section>
  )
}
