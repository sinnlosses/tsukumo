// 帯に並ぶ口1つ。
// どのボタン・修飾キーで押しても既定の動作を止め、`onGo` に移動を任せる（解決後の URL に起動トークンが乗るので、新しいタブを開かない）。
// 同じ理由でドラッグも始めない。
// 押せない口（`restartRefused` の間の、いまと違うモードの口）は移動も送信もしない。

import clsx from "clsx"
import type { MouseEvent, ReactElement } from "react"

import {
  AchievementIcon,
  CharacterIcon,
  ChatIcon,
  ReportIcon,
  TokenIcon,
  WorkIcon,
} from "../../../ui/icon/icon.tsx"
import type { ScreenNavGate as Gate } from "../hooks/use-screen-nav.ts"
import styles from "./screen-nav-gate.module.css"

const GATE_ICONS = {
  work: <WorkIcon />,
  chat: <ChatIcon />,
  character: <CharacterIcon />,
  token: <TokenIcon />,
  achievement: <AchievementIcon />,
  report: <ReportIcon />,
} satisfies Record<Gate["icon"], ReactElement>

/** `MouseEvent.button` の中ボタン。右ボタン（2）の `auxclick` では移らない。 */
const MIDDLE_BUTTON = 1

type ScreenNavGateProps = {
  readonly gate: Gate
}

export function ScreenNavGate(props: ScreenNavGateProps): ReactElement {
  const { gate } = props

  function go(event: MouseEvent<HTMLAnchorElement>): void {
    event.preventDefault()
    if (!gate.disabled) {
      gate.onGo()
    }
  }

  function onAuxClick(event: MouseEvent<HTMLAnchorElement>): void {
    if (event.button === MIDDLE_BUTTON) {
      go(event)
    }
  }

  const markedLabel =
    gate.returnMark === undefined ? undefined : `${gate.label}（${gate.returnMark.word}）`

  return (
    <a
      className={clsx(
        styles["screen-nav-gate"],
        gate.active && styles["is-active"],
        gate.disabled && styles["is-disabled"],
        gate.returnMark !== undefined && styles["has-return-mark"],
      )}
      href={gate.href}
      aria-current={gate.active ? "page" : undefined}
      aria-disabled={gate.disabled ? true : undefined}
      aria-label={markedLabel}
      title={gate.title ?? markedLabel}
      data-return-tone={gate.returnMark?.tone}
      onClick={go}
      onAuxClick={onAuxClick}
      onDragStart={(event) => {
        event.preventDefault()
      }}
    >
      <span className={styles["screen-nav-gate-icon"]} aria-hidden="true">
        {GATE_ICONS[gate.icon]}
      </span>
      <span className={styles["screen-nav-gate-label"]}>{gate.label}</span>
    </a>
  )
}
