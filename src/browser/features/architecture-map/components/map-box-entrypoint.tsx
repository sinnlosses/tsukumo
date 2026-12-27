// 説明の枠で、選んだ箱の読み始めるファイルを1行ずつ出し、押すとホストで開く。

import type { ReactElement } from "react"

import { Button } from "../../../components/ui/button/button.tsx"
import { useSession } from "../../../stores/session.ts"
import styles from "./map-box-entrypoint.module.css"
import sectionStyles from "./map-layer-description.module.css"

export function MapBoxEntrypoints(props: {
  readonly entrypoints: readonly string[]
}): ReactElement {
  const dispatch = useSession((session) => session.dispatch)
  return (
    <div className={sectionStyles["section"]}>
      <span className={sectionStyles["label"]}>エントリポイント</span>
      {props.entrypoints.map((path) => (
        <Button
          key={path}
          variant="ghost"
          size="label"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          title={path}
          className={styles["entry"]}
          onClick={() => {
            void dispatch.host.openFile({ path })
          }}
        >
          {tailOf(path)}
        </Button>
      ))}
    </div>
  )
}

/** パスの末尾の2区切り（親のディレクトリとファイル名）。 */
function tailOf(path: string): string {
  return path.split("/").slice(-2).join("/")
}
