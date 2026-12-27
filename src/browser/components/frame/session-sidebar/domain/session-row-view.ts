// サイドバーのセッションの行と、セッションのドックの顔に出す値。概況（`SessionOverview`）から選んで並べるだけで、判定は概況の側が済ませている。

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import { elapsedTextAt } from "../../../../../shared/session/turn-elapsed.ts"
import { ROOM_STATUS_MARKS } from "../../../../domain/room-status-mark.ts"
import type { SessionRowProps } from "../components/session-row/session-row.tsx"

/** 行の値のうち、時計に依らないもの。 */
type SessionFaceView = Pick<SessionRowProps, "number" | "status" | "opened" | "face" | "accent">

type SessionRowView = SessionFaceView & Pick<SessionRowProps, "place" | "speech" | "progress">

export function sessionFaceViewOf(
  overview: SessionOverview,
  { selected }: { readonly selected: boolean },
): SessionFaceView {
  const { character } = overview
  return {
    number: overview.slot,
    status: overview.status === "none" ? "hidden" : overview.status,
    opened: selected,
    face: { url: character?.face, alt: character?.name },
    accent: character?.accent,
  }
}

/** 選んだ件のセリフは会話の画面にあるので、行には出さない。 */
export function sessionRowViewOf(
  overview: SessionOverview,
  { selected, now }: { readonly selected: boolean; readonly now: number },
): SessionRowView {
  return {
    ...sessionFaceViewOf(overview, { selected }),
    place: worktreeNameOf(overview.cwd),
    speech: selected ? undefined : overview.latestSpeech,
    progress: progressOf(overview, now),
  }
}

/** 経過を数え続けている行があるか。無ければ秒の時計を止めてよい。 */
export function countsElapsed(overviews: readonly SessionOverview[]): boolean {
  return overviews.some(
    ({ progress }) => progress.kind === "shown" && progress.elapsed.origin.kind === "counting",
  )
}

/** 作業ツリーのディレクトリ名。 */
export function worktreeNameOf(cwd: string): string {
  return cwd.split("/").findLast((segment) => segment !== "") ?? cwd
}

function progressOf(
  { status, progress }: SessionOverview,
  now: number,
): SessionRowView["progress"] {
  if (progress.kind === "none") {
    return { kind: "none" }
  }
  const { word, origin } = progress.elapsed
  return {
    kind: "shown",
    segments: progress.segments,
    position:
      progress.position.kind === "shown"
        ? progress.position.text
        : status === "none"
          ? ""
          : ROOM_STATUS_MARKS[status].mark,
    phase: progress.heading,
    time: `${word} ${elapsedTextAt(origin, now)}`,
  }
}
