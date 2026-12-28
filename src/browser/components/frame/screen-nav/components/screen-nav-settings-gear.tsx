// 設定の歯車のボタン。置き場ごとに形だけが違い、どれも同じダイアログを開く。
// 画面に出るのはいつも1つなので、DOM の id（閉じたときのフォーカスの戻り先）は形が違っても同じものを使う。

import clsx from "clsx"
import { Settings } from "lucide-react"
import type { ReactElement } from "react"

import { useSettingsRequest } from "../../../../stores/settings-request.ts"
import { Button } from "../../../ui/button/button.tsx"
import { SETTINGS_GEAR_DOM_ID } from "../domain/settings-gear-dom-id.ts"
import shellStyles from "../screen-nav.module.css"
import styles from "./screen-nav-settings.module.css"

/** 読み上げに渡す名前。絵だけの形は `aria-label` と `title` で渡す。 */
const SETTINGS_LABEL = "設定"
const NEW_VERSION_LABEL = "設定（新しい版がある）"

/**
 * `band` は帯の右端、`foot` はサイドバーの下端（字を添える）、`column` は畳んだ列の下端。
 * 列には「新しい版がある」の行が出せないので、点と名前で知らせる。
 */
export type ScreenNavSettingsGearForm =
  | { readonly form: "band" }
  | { readonly form: "foot" }
  | { readonly form: "column"; readonly newVersion: boolean }

export function ScreenNavSettingsGear(props: ScreenNavSettingsGearForm): ReactElement {
  const openSettings = useSettingsRequest((state) => state.openSettings)
  const noticed = props.form === "column" && props.newVersion

  // 形ごとの寸法は器の class で当てる（部品へ渡す `className` は1つに決める）。
  // `shellStyles` の class は見た目を持たず、`screen-nav.module.css` の `@media` の選択子を当てるためだけに重ねる。
  return (
    <div
      className={clsx(
        props.form === "band" && [
          styles["screen-nav-settings"],
          shellStyles["screen-nav-settings"],
        ],
        props.form === "foot" && styles["screen-nav-settings-foot"],
        props.form === "column" && styles["screen-nav-settings-column"],
      )}
    >
      <Button
        variant="ghost"
        size={props.form === "foot" ? "label" : "body"}
        pressed="none"
        disabled={false}
        disclosure={{ kind: "dialog" }}
        id={SETTINGS_GEAR_DOM_ID}
        ariaLabel={noticed ? NEW_VERSION_LABEL : SETTINGS_LABEL}
        title={noticed ? NEW_VERSION_LABEL : SETTINGS_LABEL}
        className={styles["screen-nav-settings-toggle"]}
        onClick={() => {
          openSettings()
        }}
      >
        <Settings size={18} strokeWidth={1.8} />
        {props.form === "foot" && <span>{SETTINGS_LABEL}</span>}
        {noticed && <span className={styles["screen-nav-settings-dot"]} aria-hidden="true" />}
      </Button>
    </div>
  )
}
