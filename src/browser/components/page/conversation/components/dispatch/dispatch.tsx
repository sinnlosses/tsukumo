// 入力欄一式（<Composer>）。
// 答え待ちの枠の色はここが出す。

import type { ReactElement } from "react"

import { hasInquiry } from "../../../../../../shared/session/conversation-moment.ts"
import { useSession } from "../../../../../stores/session.ts"
import { VStack } from "../../../../ui/v-stack/v-stack.tsx"
import { Composer } from "./composer.tsx"
import styles from "./dispatch.module.css"

export function Dispatch(): ReactElement {
  const pendingActive = useSession((session) => hasInquiry(session.state))

  return (
    <VStack
      element="div"
      name={{ kind: "none" }}
      gap="sm"
      align="stretch"
      justify="start"
      wrap="nowrap"
      className={styles["dispatch"]}
    >
      {pendingActive && <div className={styles["dispatch-pending-glow"]} aria-hidden="true" />}
      <Composer />
    </VStack>
  )
}
