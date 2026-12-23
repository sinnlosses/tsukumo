// お伺いの、操作できる選択肢1つぶんの行。

import clsx from "clsx"
import type { ReactElement } from "react"

import { HStack } from "../../../../ui/h-stack/h-stack.tsx"
import type { InquiryOptionRow } from "../../domain/inquiry-answer.ts"
import { InquiryOptionContent, InquiryOptionDescription, OptionFace } from "./inquiry-detail.tsx"
import styles from "./inquiry.module.css"

/** 単一選択の radio をひとまとまりにする名前（札は1問ずつしか出ないので1つで足りる）。 */
const OPTION_GROUP_NAME = "inquiry-option"

/** ボタンは `<input>` と `<label>` の組（単一選択は radio、複数選択はチェックボックス）。 */
export function InquiryOption(props: {
  readonly option: InquiryOptionRow
  readonly multiSelect: boolean
  readonly dimmed: boolean
  readonly onToggle: (label: string) => void
  readonly onFocus: (label: string) => void
}): ReactElement {
  const { option } = props

  return (
    <li
      className={clsx(
        styles["inquiry-option"],
        option.selected && styles["is-selected"],
        props.dimmed && styles["is-dimmed"],
      )}
    >
      <OptionFace>
        <HStack
          element="label"
          name={{ kind: "none" }}
          gap="sm"
          align="baseline"
          justify="start"
          wrap="nowrap"
          className={styles["inquiry-option-choose"]}
        >
          <InquiryOptionContent
            option={option}
            multiSelect={props.multiSelect}
            mark={
              <input
                type={props.multiSelect ? "checkbox" : "radio"}
                name={props.multiSelect ? undefined : OPTION_GROUP_NAME}
                className={styles["inquiry-option-mark"]}
                checked={option.selected}
                onChange={() => props.onToggle(option.label)}
                onFocus={() => props.onFocus(option.label)}
              />
            }
          />
        </HStack>
        <InquiryOptionDescription option={option} />
      </OptionFace>
    </li>
  )
}
