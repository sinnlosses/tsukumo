// 箱を指すバッジ。入力欄の頭・利用者の吹き出し・本文・セリフで同じ形を使う。外す口（`onRemove`）があるのは入力欄だけ。

import { X } from "lucide-react"
import type { ReactElement } from "react"

import { Button } from "../../components/ui/button/button.tsx"
import { MAP_LEVEL_TEXT, type MapBoxBadgeValue } from "../../domain/map-box-mention.ts"
import styles from "./map-box-badge.module.css"

type MapBoxBadgeProps = {
  readonly badge: MapBoxBadgeValue
  readonly onRemove?: () => void
}

export function MapBoxBadge({ badge, onRemove }: MapBoxBadgeProps): ReactElement {
  return (
    <span className={styles["badge"]} data-testid="map-box-badge">
      <span className={styles["badge-title"]}>{badge.title}</span>
      <span className={styles["badge-level"]}>{MAP_LEVEL_TEXT[badge.level]}</span>
      {onRemove !== undefined && (
        <Button
          variant="ghost"
          size="label"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          ariaLabel="このモジュールのバッジを外す"
          className={styles["badge-remove"]}
          onClick={onRemove}
        >
          <X size={12} strokeWidth={2.5} aria-hidden="true" />
        </Button>
      )}
    </span>
  )
}
