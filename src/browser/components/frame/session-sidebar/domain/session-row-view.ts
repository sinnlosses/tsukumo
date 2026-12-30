// サイドバーのセッションの行と、セッションのドックの顔に出す値。状態ごとの描き分けは `ROW_STANDINGS` の表から引く。

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import type { SessionFaceProps } from "../components/session-face/session-face.tsx"
import type { SessionRowProps } from "../components/session-row/session-row.tsx"
import { ROW_STANDINGS, type RowStanding } from "./row-standing.ts"
import { type RowTime, rowTimeOf } from "./row-time.ts"

type SessionRowView = Pick<
  SessionRowProps,
  "face" | "opened" | "accent" | "place" | "emphasis" | "status" | "phase" | "speech"
> & {
  readonly time: RowTime
}

export function sessionFaceViewOf(
  overview: Omit<SessionOverview, "latestSpeech">,
  standing: RowStanding,
): SessionFaceProps {
  const { character, progress } = overview
  return {
    status: standing,
    segments: progress.kind === "none" ? [] : progress.segments,
    face: { url: character?.face, alt: character?.name },
    number: overview.slot,
  }
}

/** `speech` は、一覧を操作しているあいだ最新でないことがある。選んだ件は、状態によらず名前を強くし、セリフは会話の画面にあるので出さない。 */
export function sessionRowViewOf(
  overview: Omit<SessionOverview, "latestSpeech">,
  {
    standing,
    selected,
    speech,
  }: { readonly standing: RowStanding; readonly selected: boolean; readonly speech?: string },
): SessionRowView {
  const { status, name, phase, bubble } = ROW_STANDINGS[standing]
  return {
    face: sessionFaceViewOf(overview, standing),
    opened: selected,
    accent: overview.character?.accent,
    place: worktreeNameOf(overview.cwd),
    emphasis: selected ? "strong" : name,
    status,
    phase: phase ? phaseOf(overview) : undefined,
    speech: !selected && bubble === "speech" ? speech : undefined,
    time: rowTimeOf(overview, standing),
  }
}

/** 作業ツリーのディレクトリ名。 */
export function worktreeNameOf(cwd: string): string {
  return cwd.split("/").findLast((segment) => segment !== "") ?? cwd
}

function phaseOf({ progress }: Pick<SessionOverview, "progress">): SessionRowView["phase"] {
  return progress.kind === "none" || progress.heading === ""
    ? undefined
    : {
        position: progress.position.kind === "shown" ? progress.position.text : "",
        name: progress.heading,
      }
}
