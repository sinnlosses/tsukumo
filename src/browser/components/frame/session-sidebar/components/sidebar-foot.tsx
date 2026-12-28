// サイドバーの下端。設定の入口・動作中の claude の件数・サーバの操作の「⋯」を1行に並べる。
// 「新しい版がある」と起こし直すボタン、サーバの操作の失敗の理由は、その行の上に出す。

import type { ReactElement, ReactNode } from "react"

import { LINK_LOST_TITLE } from "../../../../domain/link-lost-title.ts"
import { useSessionOverview } from "../../../../stores/session-overview.ts"
import { useSession } from "../../../../stores/session.ts"
import { Button } from "../../../ui/button/button.tsx"
import { Menu } from "../../../ui/menu/menu.tsx"
import { VisuallyHidden } from "../../../ui/visually-hidden/visually-hidden.tsx"
import { useNewVersion } from "../hooks/use-new-version.ts"
import type { ServerRestart } from "../hooks/use-server-restart.ts"
import type { ServerStop } from "../hooks/use-server-stop.ts"
import styles from "./sidebar-foot.module.css"

export function SidebarFoot(props: {
  readonly serverStop: ServerStop
  readonly serverRestart: ServerRestart
  /** 左端に置く設定の入口。入口がほかにある置き方では `false`。 */
  readonly settingsEntry: ReactNode
}): ReactElement {
  const { serverStop, serverRestart } = props
  const { restarting } = serverRestart
  const connected = useSession((session) => session.connection === "open")
  const newVersion = useNewVersion()
  const claudes = useSessionOverview((state) => state.overviews)?.map(({ claude }) => claude) ?? []
  const runningCount = claudes.filter((claude) => claude === "running").length
  const dormantCount = claudes.filter((claude) => claude === "dormant").length
  const breakdown = `${String(runningCount)} 件が動作・${String(dormantCount)} 件が休止`
  return (
    <>
      {restarting.kind === "failed" && (
        <span role="alert" className={styles["restart-failure"]}>
          {restarting.reason}
        </span>
      )}
      {serverStop.stopping === "undelivered" && (
        <span role="alert" className={styles["stop-notice"]}>
          サーバに届かなかった
        </span>
      )}
      {newVersion && (
        <div className={styles["version-row"]}>
          <span>新しい版がある</span>
          <Button
            variant="secondary"
            size="label"
            pressed="none"
            disabled={!connected || serverRestart.inProgress}
            disclosure={{ kind: "opener" }}
            title={connected ? "新しい版のサーバに入れ替える" : LINK_LOST_TITLE}
            busy={serverRestart.inProgress}
            className={styles["restart-action"]}
            onClick={serverRestart.request}
          >
            起こし直す
          </Button>
        </div>
      )}
      <div className={styles["sidebar-foot"]}>
        {props.settingsEntry}
        <span className={styles["claude-count"]} title={breakdown}>
          {`claude ${String(runningCount)} 件`}
          <VisuallyHidden element="span">{`（${breakdown}）`}</VisuallyHidden>
        </span>
        <div className={styles["server-menu"]}>
          <Menu
            triggerLabel="サーバの操作"
            disabled={false}
            className={styles["server-menu-trigger"]}
            items={[
              {
                kind: "item",
                key: "stop-server",
                label: "止めて終わる",
                note: connected ? "全部のセッションを閉じて、サーバを終える" : LINK_LOST_TITLE,
                tone: "default",
                disabled: !connected || serverStop.stopping === "sending",
                separatorBefore: false,
                onSelect: serverStop.request,
              },
            ]}
          />
        </div>
      </div>
    </>
  )
}
