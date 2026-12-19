// 状態を色の図柄で示す印。中身は Astryx の `Icon` で、読み上げの名前は `label`。動かさない。
// 色はテーマが `--color-icon-*` を `--state-*` に写すので、ここでは色を足さない。

import { Icon, type IconColor, type IconName } from "@astryxdesign/core/Icon"
import type { ReactElement } from "react"

type StatusIconStatus = "ok" | "warn" | "ng"

export type StatusIconProps = {
  readonly status: StatusIconStatus
  readonly label: string
}

const STATUS_ICON = {
  ok: { icon: "success", color: "success" },
  warn: { icon: "warning", color: "warning" },
  ng: { icon: "error", color: "error" },
} satisfies Record<StatusIconStatus, { readonly icon: IconName; readonly color: IconColor }>

export function StatusIcon(props: StatusIconProps): ReactElement {
  const entry = STATUS_ICON[props.status]
  return <Icon icon={entry.icon} color={entry.color} size="sm" label={props.label} />
}
