// サイドバーのセッションの行と、セッションのドックの顔に出す値。状態ごとの描き分けは `ROW_STANDINGS` の表から引く。

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import type { SessionFaceProps } from "../components/session-face/session-face.tsx"
import type { SessionRowProps } from "../components/session-row/session-row.tsx"
import { ROW_STANDINGS, rowStandingOf } from "./row-standing.ts"
import { type RowTime, rowTimeOf } from "./row-time.ts"

type SessionRowView = Pick<
  SessionRowProps,
  "face" | "opened" | "accent" | "place" | "emphasis" | "status" | "phase" | "speech"
> & {
  readonly time: RowTime
}

export function sessionFaceViewOf(
  overview: Omit<SessionOverview, "latestSpeech">,
): SessionFaceProps {
  const { character, progress } = overview
  return {
    status: rowStandingOf(overview),
    segments: progress.kind === "none" ? [] : progress.segments,
    face: { url: character?.face, alt: character?.name },
    number: overview.slot,
  }
}

/** `speech` は、一覧を操作しているあいだ最新でないことがある。選んだ件は、状態によらず名前を強くし、セリフは会話の画面にあるので出さない。 */
export function sessionRowViewOf(
  overview: Omit<SessionOverview, "latestSpeech">,
  { selected, speech }: { readonly selected: boolean; readonly speech?: string },
): SessionRowView {
  const standing = ROW_STANDINGS[rowStandingOf(overview)]
  return {
    face: sessionFaceViewOf(overview),
    opened: selected,
    accent: overview.character?.accent,
    place: worktreeNameOf(overview.cwd),
    emphasis: selected ? "strong" : standing.name,
    status: standing.status,
    phase: standing.phase ? phaseOf(overview) : undefined,
    speech: !selected && standing.bubble === "speech" ? speech : undefined,
    time: rowTimeOf(overview),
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
