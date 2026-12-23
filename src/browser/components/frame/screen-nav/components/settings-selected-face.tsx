import type { ReactElement } from "react"

import { Button } from "../../../ui/button/button.tsx"
import { useStateFilePath } from "../hooks/use-state-file-path.ts"
import styles from "./screen-nav-settings-dialog.module.css"
import { ScreenNavSettingsFaceFrame } from "./screen-nav-settings-face-frame.tsx"
import { STATE_FILE, type Face } from "./screen-nav-settings-face.tsx"
import type { ScreenNavSettingsProps } from "./screen-nav-settings.tsx"

/** 選んでいる面の中身。自前の下端を持たない面には、枠と「このページを既定に戻す」を付ける。 */
export function SettingsSelectedFace(props: {
  readonly face: Face
  readonly settings: ScreenNavSettingsProps["settings"]
}): ReactElement {
  const { face, settings } = props
  const stateFilePath = useStateFilePath()
  const store = {
    group: face.group,
    store: face.store === STATE_FILE ? stateFilePath : face.store,
  }
  if (face.foot === "own") {
    return <face.Body title={face.label} store={store} />
  }
  const reset = settings.pageReset[face.key]
  return (
    <ScreenNavSettingsFaceFrame
      title={face.label}
      store={store}
      saveNotice={settings.saveNotice}
      foot={
        <Button
          variant="secondary"
          size="label"
          pressed="none"
          disabled={reset.count === 0}
          disclosure={{ kind: "none" }}
          className={styles["reset"]}
          onClick={reset.onReset}
        >
          {`このページを既定に戻す（${String(reset.count)}件）`}
        </Button>
      }
    >
      <face.Body settings={settings} />
    </ScreenNavSettingsFaceFrame>
  )
}
