// 一覧に並ぶセッションの架空の概況。

import type {
  SessionOverview,
  SessionOverviewProgress,
} from "../../src/shared/session/session-overview.ts"
import type { TurnElapsedOrigin } from "../../src/shared/session/turn-elapsed.ts"
import type { WorkSegmentState } from "../../src/shared/session/work-segment.ts"
import { checkedSessionSlot } from "./session-slot.ts"

/** 何も動いていない件。`patch` に書いたところだけを差し替える。 */
export function fakeSessionOverview(
  slot: number,
  patch: Partial<Omit<SessionOverview, "slot">> = {},
): SessionOverview {
  return {
    slot: checkedSessionSlot(slot),
    status: "none",
    progress: { kind: "none" },
    inquiries: [],
    lanes: [],
    cwd: `/架空/作業ツリー-${String(slot)}`,
    claude: "running",
    ...patch,
  }
}

/** 3フェーズの2つめにいる進み。`patch` に書いたところだけを差し替える。 */
export function shownProgress(
  patch: Partial<{
    readonly heading: string
    readonly segments: readonly WorkSegmentState[]
    readonly origin: TurnElapsedOrigin
  }> = {},
): SessionOverviewProgress {
  return {
    kind: "shown",
    heading: patch.heading ?? "架空のフェーズB",
    position: { kind: "shown", text: "2/3" },
    segments: patch.segments ?? ["done", "current", "upcoming"],
    elapsed: { word: "経過", origin: patch.origin ?? { kind: "counting", startedAt: 0 } },
  }
}
