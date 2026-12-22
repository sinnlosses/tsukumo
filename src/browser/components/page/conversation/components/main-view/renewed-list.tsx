// 会話の更新（ループが1件を終えるごとの `/clear`）のあとの最初のやり取りのカードの末尾に出す、終えた会話の一覧。
// お願いのある行を開いて出し、お願いの無い会話は「お願いの無い会話 n件」の畳んだ1行に入れる。お願いが1件も無ければ畳んだ1行だけ。
// 行を押すと切り替え画面をその会話を選んだ状態で開く（切り替えはしない）。

import type { ReactElement } from "react"

import type { SessionId } from "../../../../../../shared/session/session-id.ts"
import type { FinishedConversation } from "../../../../../../shared/session/session-record.ts"
import { Collapsible } from "../../../../ui/collapsible/collapsible.tsx"
import { ChevronRightIcon } from "../../../../ui/icon/icon.tsx"
import { List, ListItem } from "../../../../ui/list/list.tsx"
import { Surface } from "../../../../ui/surface/surface.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import type { RenewedRow } from "./domain/renewed-list.ts"
import { useRenewedList } from "./hooks/use-renewed-list.ts"
import styles from "./main-view.module.css"

export function RenewedList(props: {
  readonly past: readonly FinishedConversation[]
}): ReactElement | undefined {
  const { list, onOpen } = useRenewedList(props.past)
  if (list.kind === "none") {
    return undefined
  }
  const quietLabel =
    list.kind === "quiet"
      ? `このループで終えた会話 ${String(list.total)}件`
      : `お願いの無い会話 ${String(list.quiet.length)}件`
  return (
    <Surface tone="raised" space="md" radius="lg" shadow="none" className={styles["renewed-list"]}>
      {list.kind === "listed" && (
        <>
          <div className={styles["renewed-head"]}>
            <Text element="span" size="label" tone="ink" weight="bold" className="">
              前の会話のお願い
            </Text>
            <Text element="span" size="label" tone="ink-soft" weight="normal" className="">
              {` ${String(list.withFavor.length)}件 · このループで終えた会話 ${String(list.total)}件`}
            </Text>
          </div>
          <List hasDividers numbered={false} textSize="standard">
            {list.withFavor.map((row) => (
              <RenewedItem key={row.sessionId} row={row} onOpen={onOpen} />
            ))}
          </List>
        </>
      )}
      {list.quiet.length > 0 && (
        <Collapsible
          defaultOpen={false}
          chevronPosition="start"
          textSize="label"
          trigger={quietLabel}
        >
          <List hasDividers={false} numbered={false} textSize="compact">
            {list.quiet.map((row) => (
              <RenewedItem key={row.sessionId} row={row} onOpen={onOpen} />
            ))}
          </List>
        </Collapsible>
      )}
    </Surface>
  )
}

function RenewedItem(props: {
  readonly row: RenewedRow
  readonly onOpen: (sessionId: SessionId) => void
}): ReactElement {
  const { row } = props
  return (
    <ListItem
      mark={
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="normal"
          className={styles["renewed-short-id"]}
        >
          {row.shortId}
        </Text>
      }
      label={
        <>
          <Text
            element="span"
            size="label"
            tone="ink-soft"
            weight="normal"
            className={styles["renewed-task-id"]}
          >
            {row.taskId}
          </Text>{" "}
          {row.name}
        </>
      }
      description={
        row.favor === "" ? undefined : (
          <>
            <Text element="span" size="label" tone="accent" weight="bold" className="">
              お願い
            </Text>{" "}
            <Text element="span" size="label" tone="ink-soft" weight="normal" className="">
              {row.favor}
            </Text>
          </>
        )
      }
      end={<ChevronRightIcon />}
      onClick={() => {
        props.onOpen(row.sessionId)
      }}
    />
  )
}
