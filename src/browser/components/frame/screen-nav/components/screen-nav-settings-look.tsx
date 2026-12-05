// 設定のダイアログの「見た目」の面。テーマの見本の札と、いつも開いた「カスタムの色」（色ごとの行：色見本の四角＋16進の読み出し）、背景の暗さ・パネルのぼかし・パネルの濃さの範囲入力を置く。
// 色の読み書きは `ScreenNavSettings.colors` と `themeId`・`onChooseTheme`（`useAppearanceColor`）のまま。

import { Fragment, useId, type ReactElement } from "react"

import { BLUR_RANGE, FILL_RANGE } from "../../../../../shared/session/gear-preference.ts"
import { VEIL_PERCENT_RANGE } from "../../../../domain/appearance-adjust.ts"
import { APPEARANCE_THEMES } from "../../../../domain/appearance-color.ts"
import { SETTING_GROUP_LABEL } from "../../../../domain/setting-entry.ts"
import { Slider } from "../../../ui/slider/slider.tsx"
import { Surface } from "../../../ui/surface/surface.tsx"
import { Text } from "../../../ui/text/text.tsx"
import type { ScreenNavSettingsItem, SettingItemKey } from "../hooks/use-settings.ts"
import styles from "./screen-nav-settings-look.module.css"
import { ScreenNavSettingsRow } from "./screen-nav-settings-row.tsx"
import rowStyles from "./screen-nav-settings.module.css"
import type { ScreenNavSettingsProps } from "./screen-nav-settings.tsx"

export function ScreenNavSettingsLookFace(props: ScreenNavSettingsProps): ReactElement {
  const { settings } = props
  const { adjust } = settings
  const fieldId = useId()

  return (
    <>
      <div className={styles["presets"]} role="group" aria-label="テーマ">
        {APPEARANCE_THEMES.map((theme) => (
          <button
            key={theme.id}
            type="button"
            className={styles["preset"]}
            aria-pressed={settings.themeId === theme.id}
            onClick={() => {
              settings.onChooseTheme(theme)
            }}
          >
            <span
              className={styles["preset-sample"]}
              style={{ backgroundColor: theme.ground, color: theme.ink }}
              aria-hidden="true"
            >
              <i className={styles["preset-surface"]} style={{ backgroundColor: theme.surface }}>
                領域
              </i>
              {theme.name}
            </span>
            {theme.id === "night" ? "夜（既定）" : theme.name}
          </button>
        ))}
      </div>
      <div role="group" aria-labelledby={`${fieldId}-custom`}>
        <p id={`${fieldId}-custom`} className={rowStyles["screen-nav-settings-group-heading"]}>
          {SETTING_GROUP_LABEL["custom-color"]}
          <span className={rowStyles["screen-nav-settings-group-note"]}>
            地・領域・字の3色を 16 進で決める
          </span>
        </p>
        {settings.colors.map((color) => (
          <Fragment key={color.key}>
            <ScreenNavSettingsRow
              itemKey={`color-${color.key}`}
              item={settings.items[`color-${color.key}`]}
              name={<label htmlFor={`${fieldId}-${color.key}`}>{color.label}</label>}
            >
              <div className={styles["control"]}>
                <input
                  id={`${fieldId}-${color.key}`}
                  className={styles["swatch"]}
                  type="color"
                  value={color.value}
                  onChange={(event) => {
                    color.onChange(event.target.value)
                  }}
                />
                <Surface
                  element="div"
                  tone="ground"
                  space="none"
                  radius="md"
                  shadow="none"
                  className={styles["hex-face"]}
                >
                  <span className={styles["hex"]}>{color.value}</span>
                </Surface>
              </div>
            </ScreenNavSettingsRow>
            {settings.colorNotice.kind === "shown" && settings.colorNotice.key === color.key && (
              <Text
                element="p"
                ref={scrollIntoNearest}
                size="label"
                tone="state-warn"
                weight="inherit"
                className={rowStyles["screen-nav-settings-notice"]}
              >
                {settings.colorNotice.text}
              </Text>
            )}
          </Fragment>
        ))}
      </div>
      <RangeRow
        itemKey="veil"
        item={settings.items.veil}
        label="背景の暗さ"
        range={VEIL_PERCENT_RANGE}
        value={adjust.veilPercent}
        readout={
          adjust.veilFollowsPack ? `${adjust.veilPercent}%（パックの値）` : `${adjust.veilPercent}%`
        }
        onChange={adjust.onChangeVeilPercent}
      />
      <RangeRow
        itemKey="blur"
        item={settings.items.blur}
        label="パネルのぼかし"
        range={BLUR_RANGE}
        value={adjust.blur}
        readout={`${adjust.blur}px`}
        onChange={adjust.onChangeBlur}
      />
      <RangeRow
        itemKey="fill"
        item={settings.items.fill}
        label="パネルの濃さ"
        range={FILL_RANGE}
        value={adjust.fill}
        readout={`${adjust.fill}%`}
        onChange={adjust.onChangeFill}
      />
    </>
  )
}

function RangeRow(props: {
  readonly itemKey: SettingItemKey
  readonly item: ScreenNavSettingsItem
  readonly label: string
  readonly range: { readonly min: number; readonly max: number }
  readonly value: number
  readonly readout: string
  readonly onChange: (value: number) => void
}): ReactElement {
  return (
    <ScreenNavSettingsRow
      itemKey={props.itemKey}
      item={props.item}
      name={<span>{props.label}</span>}
    >
      <div className={styles["control"]}>
        <Slider
          label={props.label}
          labelVisibility="hidden"
          valueText="shown"
          formatValue={() => props.readout}
          min={props.range.min}
          max={props.range.max}
          step={1}
          value={props.value}
          disabled={false}
          onChange={props.onChange}
        />
      </div>
    </ScreenNavSettingsRow>
  )
}

/**
 * 断った理由は面の下端の外に出ることがあるので、出たときに面の中へ送る。
 * 理由が出たときだけ呼ばれるよう、モジュールの関数にして参照を変えない。
 */
function scrollIntoNearest(element: HTMLElement | null): void {
  element?.scrollIntoView({ block: "nearest" })
}
