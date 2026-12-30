// サイドバーの起点のセッションの行の下に入れ子で並べる、レーン1本ずつの行（顔と席の番号・タスクの ID・題・位置・一言の吹き出し）。
// 操作を持たない。

import type { ReactElement } from "react"

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import { CharacterFace } from "../../character-face.tsx"
import { useHeldSpeech } from "../hooks/use-held-speech.ts"
import styles from "./nested-lane-list.module.css"

type LaneOrigin = {
  /** 起点のセッションの状態。 */
  readonly status: SessionOverview["status"]
  readonly character: SessionOverview["character"]
  /** 一言を畳むか（起点のセッションを選んでいるあいだ）。 */
  readonly speechFolded: boolean
  readonly speechHeld: boolean
}

/** 顔はどのレーンも起点のセッションのキャラクターで、見分けは席の番号。 */
export function NestedLaneList({
  name,
  lanes,
  ...origin
}: LaneOrigin & {
  readonly name: string
  readonly lanes: SessionOverview["lanes"]
}): ReactElement | undefined {
  const accent = origin.character?.accent
  if (lanes.length === 0) {
    return undefined
  }
  return (
    <ol
      className={styles["lanes"]}
      aria-label={`${name}のレーン`}
      {...(accent === undefined ? {} : { style: { "--room-accent": accent } })}
    >
      {lanes.map((lane) => (
        <NestedLane key={lane.taskId} lane={lane} {...origin} />
      ))}
    </ol>
  )
}

function NestedLane(
  props: LaneOrigin & { readonly lane: SessionOverview["lanes"][number] },
): ReactElement {
  const { lane, character } = props
  const speech = useHeldSpeech({ status: props.status, speech: lane.speech }, props.speechHeld)
  return (
    <li className={styles["lane"]}>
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
        {!props.speechFolded && speech !== undefined && (
          <span className={styles["speech"]}>{speech}</span>
        )}
      </span>
    </li>
  )
}
