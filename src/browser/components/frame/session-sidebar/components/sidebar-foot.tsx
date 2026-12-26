// サイドバーの下端。サーバを終えるボタンを置く。

import type { ReactElement } from "react"

import { LINK_LOST_TITLE } from "../../../../domain/link-lost-title.ts"
import { useSession } from "../../../../stores/session.ts"
import { Button } from "../../../ui/button/button.tsx"
import type { ServerStop } from "../hooks/use-server-stop.ts"
import styles from "./sidebar-foot.module.css"

export function SidebarFoot(props: { readonly serverStop: ServerStop }): ReactElement {
  const { stopping, request } = props.serverStop
  const connected = useSession((session) => session.connection === "open")
  return (
    <div className={styles["sidebar-foot"]}>
      {stopping === "undelivered" && (
        <span role="alert" className={styles["stop-notice"]}>
          サーバに届かなかった
        </span>
      )}
      <Button
        variant="ghost"
        size="label"
        pressed="none"
        disabled={!connected || stopping === "sending"}
        disclosure={{ kind: "dialog" }}
        title={connected ? "全部のセッションを閉じて、サーバを終える" : LINK_LOST_TITLE}
        busy={stopping === "sending"}
        className={styles["stop-server"]}
        onClick={request}
      >
        止めて終わる
      </Button>
    </div>
  )
}
