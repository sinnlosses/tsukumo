// 駆動が送り出すイベントの振り分け。見張りに見せたうえで、受け手へ流すものを選ぶ。

import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import type { PresentSceneKeeper } from "../../core/present-scene-keeper.ts"
import { stepLimitPromptText } from "../../core/progress-nudge.ts"
import type { SessionDriverOptions } from "../../core/session-driver.ts"
import type { SessionEnding } from "../../core/session/session-ending.ts"
import type { StepWatch } from "../../core/step-watch.ts"
import type { watchProgressNudge } from "./progress-nudge-watch.ts"

type EventDeliveryPorts = {
  readonly mode: SessionDriverOptions["mode"]
  readonly turnStepLimit: number
  readonly presentScene: Pick<PresentSceneKeeper, "observe">
  readonly progressNudge: Pick<ReturnType<typeof watchProgressNudge>, "observe">
  readonly stepWatch: StepWatch
  readonly dropBrief: () => void
  readonly sendNudge: (prompt: string) => void
  readonly ending: Pick<SessionEnding, "deliver">
}

/**
 * イベントを1件ずつ受ける関数を作る。
 * `delegate-progress` と `progress-nudged` は見張りが見るだけで、受け手へは流さない。
 */
export function createEventDelivery({
  mode,
  turnStepLimit,
  presentScene,
  progressNudge,
  stepWatch,
  dropBrief,
  sendNudge,
  ending,
}: EventDeliveryPorts): (event: SessionEvent) => void {
  return (event) => {
    presentScene.observe(event)
    progressNudge.observe(event)
    if (mode.kind === "work" && stepWatch.observe(event) === "exceeded") {
      sendNudge(stepLimitPromptText(turnStepLimit))
    }
    if (event.kind === "delegate-progress" || event.kind === "progress-nudged") {
      return
    }
    if (event.kind === "turn-finished") {
      dropBrief()
    }
    ending.deliver(event)
  }
}
