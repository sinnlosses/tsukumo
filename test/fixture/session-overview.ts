// 一覧に並ぶセッションの架空の概況。

import type { SessionOverview } from "../../src/shared/session/session-overview.ts"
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
