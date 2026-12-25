// 書き出した文書で、JS を使わずに開閉する口（隠したチェックボックスと `<label>` の組）。
// 開閉する先は、書き出した文書の基礎の CSS がこの class とチェックの有無で選ぶ。

import { type ReactElement, useId } from "react"

import { DisclosureMark } from "../../../components/ui/disclosure/disclosure.tsx"

/** 「ほか n 件」の先の行を開閉する口。`checked` は保存したときに開いていたか。 */
export function ExportMoreToggle(props: {
  readonly hiddenCount: number
  readonly checked: boolean
}): ReactElement {
  const id = useId()
  return (
    <>
      <input
        type="checkbox"
        id={id}
        className="report-export-more-toggle"
        defaultChecked={props.checked}
      />
      <label htmlFor={id}>{`ほか ${props.hiddenCount} 件`}</label>
    </>
  )
}

/** 表の行の詳しい中身を開閉する口。`label` は口の名前、`className` は印を置く幅。 */
export function ExportDetailToggle(props: {
  readonly label: string
  readonly checked: boolean
  readonly className: string
}): ReactElement {
  const id = useId()
  return (
    <>
      <input
        type="checkbox"
        id={id}
        className="report-export-detail-toggle"
        aria-label={props.label}
        defaultChecked={props.checked}
      />
      <label htmlFor={id} className={props.className}>
        <DisclosureMark />
      </label>
    </>
  )
}
