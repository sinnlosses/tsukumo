// サイドバーの起点のセッションの行の下に入れ子で並べる、レーン1本ずつの行（顔と席の番号・タスクの ID・題・位置・一言の吹き出し）。
// 操作を持たない。

import type { ReactElement } from "react"

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import { CharacterFace } from "../../character-face.tsx"
import styles from "./nested-lane-list.module.css"

/** 顔はどのレーンも起点のセッションのキャラクターで、見分けは席の番号。 */
export function NestedLaneList(props: {
  readonly name: string
  readonly lanes: SessionOverview["lanes"]
  readonly character: SessionOverview["character"]
  /** 一言を畳むか（起点のセッションを選んでいるあいだ）。 */
  readonly speechFolded: boolean
}): ReactElement | undefined {
  const { character } = props
  if (props.lanes.length === 0) {
    return undefined
  }
  return (
    <ol
      className={styles["lanes"]}
      aria-label={`${props.name}のレーン`}
      {...(character?.accent === undefined ? {} : { style: { "--room-accent": character.accent } })}
    >
      {props.lanes.map((lane) => (
        <li key={lane.taskId} className={styles["lane"]}>
          <span className={styles["face"]}>
            <CharacterFace
              url={character?.face}
              alt={character?.name}
              className={styles["face-image"] ?? ""}
            />
            <span className={styles["seat"]}>{lane.seat}</span>
          </span>
          <span className={styles["main"]}>
            <span className={styles["head"]}>
              <span className={styles["task"]}>{lane.taskId}</span>
              <span className={styles["title"]}>{lane.title}</span>
              {lane.position !== "" && <span className={styles["position"]}>{lane.position}</span>}
            </span>
            {!props.speechFolded && lane.speech !== undefined && (
              <span className={styles["speech"]}>{lane.speech}</span>
            )}
          </span>
        </li>
      ))}
    </ol>
  )
}
