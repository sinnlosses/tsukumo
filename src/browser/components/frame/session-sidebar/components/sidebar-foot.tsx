// サイドバーの下端。動作中と休止中の claude の件数、「新しい版」とサーバを起こし直すボタン、サーバを終えるボタンを置く。

import type { ReactElement } from "react"

import { LINK_LOST_TITLE } from "../../../../domain/link-lost-title.ts"
import { useSessionOverview } from "../../../../stores/session-overview.ts"
import { useSession } from "../../../../stores/session.ts"
import { Button } from "../../../ui/button/button.tsx"
import { useNewVersion } from "../hooks/use-new-version.ts"
import type { ServerRestart } from "../hooks/use-server-restart.ts"
import type { ServerStop } from "../hooks/use-server-stop.ts"
import styles from "./sidebar-foot.module.css"

export function SidebarFoot(props: {
  readonly serverStop: ServerStop
  readonly serverRestart: ServerRestart
}): ReactElement {
  const { serverStop, serverRestart } = props
  const { restarting } = serverRestart
  const stopSending = serverStop.stopping === "sending"
  const connected = useSession((session) => session.connection === "open")
  const newVersion = useNewVersion()
  const claudes = useSessionOverview((state) => state.overviews)?.map(({ claude }) => claude) ?? []
  const runningCount = claudes.filter((claude) => claude === "running").length
  const dormantCount = claudes.filter((claude) => claude === "dormant").length
  return (
    <div className={styles["sidebar-foot"]}>
      {restarting.kind === "failed" && (
        <span role="alert" className={styles["restart-failure"]}>
          {restarting.reason}
        </span>
      )}
      <span className={styles["claude-count"]}>
        {`claude ${String(runningCount)} 件が動作・${String(dormantCount)} 件が休止`}
      </span>
      {serverStop.stopping === "undelivered" && (
        <span role="alert" className={styles["stop-notice"]}>
          サーバに届かなかった
        </span>
      )}
      {newVersion && (
        <>
          <span className={styles["new-version"]}>新しい版</span>
          <Button
            variant="secondary"
            size="label"
            pressed="none"
            disabled={!connected || serverRestart.inProgress}
            disclosure={{ kind: "opener" }}
            title={connected ? "新しい版のサーバに入れ替える" : LINK_LOST_TITLE}
            busy={serverRestart.inProgress}
            className={styles["foot-action"]}
            onClick={serverRestart.request}
          >
            起こし直す
          </Button>
        </>
      )}
      <Button
        variant="ghost"
        size="label"
        pressed="none"
        disabled={!connected || stopSending}
        disclosure={{ kind: "dialog" }}
        title={connected ? "全部のセッションを閉じて、サーバを終える" : LINK_LOST_TITLE}
        busy={stopSending}
        className={styles["foot-action"]}
        onClick={serverStop.request}
      >
        止めて終わる
      </Button>
    </div>
  )
}
