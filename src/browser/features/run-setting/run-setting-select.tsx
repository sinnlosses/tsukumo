// モデル・effort・許可モード・書き上げる速さの吊り下げのカード。
// `appearance: base-select`（customizable select）で描き、キーボードの操作（↑↓・Enter・Esc）・
// 選択肢の開き方・`change` の発火はブラウザに任せる。
//
// 閉じた口は `<selectedcontent>` がいまの `<option>` の中身をそのまま写す（React からは渡せない）ので、
// 各行は「閉じていても出す絵」（`icon`）と「開いたときだけ出す中身」（`row`）に分ける。
// 閉じた口は `selectedcontent` の中の `.run-setting-select-row` から名前（`data-part="name"`）だけを残し、絵と名前を写す（`run-setting-select.module.css`）。
//
// customizable select を描けないブラウザ（Safari 26 より前など）では、`<selectedcontent>` が写らず option の中身が文字として連なる。
// そのため閉じた口と同じ絵を `RunSettingSelectFallback` が描き、CSS の `@supports` で透明にした `<select>` をその上に重ねる。

import clsx from "clsx"
import { Check, ChevronDown } from "lucide-react"
import type { ReactElement, ReactNode } from "react"

import type { SettingDot } from "./model-permission.ts"
import styles from "./run-setting-select.module.css"

export type RunSettingSelectOption = {
  readonly value: string
  readonly disabled: boolean
  /** customizable select を描けないブラウザの OS 標準の一覧に出す名前（`<option label>`）。 */
  readonly label: string
  /** 閉じた口でも出す絵（モデルの頭文字・effort の棒・許可モードの盾）。 */
  readonly icon: ReactNode
  /** 開いたときだけ出す中身（名前・用途や段の字・注意）。 */
  readonly row: ReactNode
}

type RunSettingSelectProps = {
  readonly id: string
  readonly ariaLabel: string
  /** 吊り下げのカードの頭の見出し（「モデル」「effort」「許可モード」）。 */
  readonly heading: string
  readonly value: string
  readonly options: readonly RunSettingSelectOption[]
  readonly disabled: boolean
  /** 「全部許す」のときだけ絵と字に意味の色を載せる。呼び出し側が渡す。 */
  readonly danger: boolean
  /** `row` は選択肢を横に並べる（effort の5本の棒）。閉じた口の絵（`icon`）は列の形では出さない。 */
  readonly layout: "list" | "row"
  /** `field` は絵・いまの名前・開閉の矢印を並べた口（設定の欄）、`chip` は同じ並びの札（入力欄の下の行。選択肢は上へ開く）。 */
  readonly mouth: "field" | "chip"
  readonly title?: string
  /** 口の右肩の点。字は持たず、意味は `title` が言う。 */
  readonly dot: SettingDot
  readonly onChange: (value: string) => void
}

export function RunSettingSelect(props: RunSettingSelectProps): ReactElement {
  return (
    <span className={styles["run-setting-select-wrap"]}>
      <RunSettingSelectFallback {...props} />
      <RunSettingSelectBody {...props} />
      {props.dot !== "none" && (
        <span className={styles["run-setting-dot"]} data-dot={props.dot} aria-hidden="true" />
      )}
    </span>
  )
}

/** customizable select を描けないブラウザで、閉じた口の絵の代わりに見せる写し。押すのは上に重ねた `<select>`。 */
function RunSettingSelectFallback(props: RunSettingSelectProps): ReactElement {
  const selected = props.options.find((option) => option.value === props.value)
  return (
    <span
      className={clsx(selectClassName(props), styles["run-setting-select-fallback"])}
      aria-hidden="true"
    >
      <span className={styles["run-setting-select-button"]}>
        <span className={styles["run-setting-select-closed"]}>
          {selected !== undefined && (
            <>
              <span className={styles["run-setting-select-icon"]}>{selected.icon}</span>
              <span className={styles["run-setting-select-row"]}>{selected.row}</span>
            </>
          )}
        </span>
        <ChevronDown size={14} strokeWidth={2} className={styles["run-setting-select-chevron"]} />
      </span>
    </span>
  )
}

function RunSettingSelectBody(props: RunSettingSelectProps): ReactElement {
  // customizable select は `label` があると option の中身の代わりに label の字だけを描くので、描けないブラウザでだけ付ける。
  const usesNativeList = !CSS.supports("appearance", "base-select")
  return (
    <select
      id={props.id}
      aria-label={props.ariaLabel}
      className={selectClassName(props)}
      value={props.value}
      disabled={props.disabled}
      title={props.title}
      onChange={(event) => props.onChange(event.target.value)}
    >
      <button type="button" className={styles["run-setting-select-button"]}>
        <selectedcontent className={styles["run-setting-select-closed"]} />
        <ChevronDown
          size={14}
          strokeWidth={2}
          className={styles["run-setting-select-chevron"]}
          aria-hidden="true"
        />
      </button>
      <div className={styles["run-setting-select-heading"]} aria-hidden="true">
        {props.heading}
      </div>
      {props.options.map((option) => (
        <option
          // `<selectedcontent>` は選び直したときにしか option の中身を写し直さないので、名前が替わったら（モデルの版が届いたとき）option を入れ替えて選び直させる。
          key={`${option.value}\n${option.label}`}
          value={option.value}
          {...(usesNativeList && { label: option.label })}
          disabled={option.disabled}
          className={styles["run-setting-select-option"]}
        >
          {/* `row` レイアウト（effort）は縁取りと名前の太字で選ばれている段を示すので、✓ の枠を置かない。
              選ばれていない行にも同じ幅の枠を置き、絵の列を揃える。 */}
          {props.layout === "list" && (
            <span className={styles["run-setting-select-check"]} aria-hidden="true">
              {option.value === props.value && <Check size={14} strokeWidth={2.4} />}
            </span>
          )}
          <span className={styles["run-setting-select-icon"]} aria-hidden="true">
            {option.icon}
          </span>
          <span className={styles["run-setting-select-row"]}>{option.row}</span>
        </option>
      ))}
    </select>
  )
}

function selectClassName(props: RunSettingSelectProps): string {
  return clsx(
    styles["run-setting-select"],
    props.danger && styles["is-danger"],
    props.layout === "row" && styles["is-row"],
    props.mouth === "field" ? styles["is-field"] : styles["is-chip"],
  )
}
