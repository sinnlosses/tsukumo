// 設定の選択を区切りボタンで描くかプルダウンで描くかを、ラベルの幅の見積もりで決める。
// 係数は Astryx の SegmentedControl の CHOICE_SEGMENT_SIZE の寸法なので、大きさを変えるときは係数も一緒に変える。

import { sumBy } from "remeda"

import { displayWidth } from "./display-width.ts"

/** 選択の口が使える幅。px は CSS の custom property の値の写しで、cssSource がその出どころ。 */
export const CHOICE_ROOM = {
  settings: {
    px: 252,
    cssSource: "--settings-control-column − --settings-reset-slot − --inline-control",
  },
  workflow: { px: 288, cssSource: "--settings-control-column" },
} as const satisfies Record<string, { readonly px: number; readonly cssSource: string }>

export const CHOICE_SEGMENT_SIZE = "sm"

const SEGMENT_COUNT = { min: 2, max: 4 } as const
const FONT_PX = 12
const SEGMENT_PADDING_PX = 16
const SEGMENT_GAP_PX = 2
const TRACK_PADDING_PX = 8
const SLACK_PX = 8

export function choiceControlOf(labels: readonly string[], room: number): "segmented" | "select" {
  const count = labels.length
  if (count < SEGMENT_COUNT.min || count > SEGMENT_COUNT.max) {
    return "select"
  }
  const estimate =
    sumBy(labels, displayWidth) * FONT_PX +
    count * SEGMENT_PADDING_PX +
    (count - 1) * SEGMENT_GAP_PX +
    TRACK_PADDING_PX
  return estimate + SLACK_PX <= room ? "segmented" : "select"
}
