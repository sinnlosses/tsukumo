// 切り替え先に出すセッションの一覧を、どこから読むかを決める配線。

import { createFakeSessionCatalog } from "../server/session-driver/adapter/fake/fake-session-resume.ts"
import {
  listRepositorySessions,
  readCleanupPeriodDays,
  transcriptPresence,
  writeUserSessionTitle,
} from "../server/session-driver/adapter/sdk/sdk-session.ts"
import { createSessionPinFile } from "../server/session-driver/adapter/session-pin-file.ts"
import {
  createSessionCatalog,
  type SessionCatalog,
} from "../server/session-driver/core/session/session-catalog.ts"
import type { SwallowedFailurePlace } from "../shared/diagnostic/swallowed-failure.ts"
import type { SessionSlot } from "../shared/session/session-slot.ts"
import type { SessionWorkplace } from "./session-workplace.ts"
import { fakeSceneOf, type WiringContext } from "./wiring-context.ts"

/** fake driver なら疑似セッションの一覧（ピンはメモリだけ）、それ以外は SDK の一覧とホームのピンの保存先。 */
export function chooseSessionCatalog(
  context: WiringContext,
  workplace: SessionWorkplace,
  slot: SessionSlot,
  reportFailure: (place: SwallowedFailurePlace, error: unknown) => void,
): SessionCatalog {
  const { driver } = context
  switch (driver.kind) {
    case "sdk":
      return createSessionCatalog({
        read: () => listRepositorySessions(workplace.cwd),
        readCleanupPeriodDays: () => readCleanupPeriodDays(workplace.cwd),
        transcriptPresence,
        pinStore: createSessionPinFile((error) =>
          reportFailure({ feature: "session", place: "session-pin" }, error),
        ),
        writeTitle: (sessionId, title) =>
          writeUserSessionTitle(sessionId, title, (error) =>
            reportFailure({ feature: "session", place: "session-title" }, error),
          ),
        now: context.now,
        cwd: workplace.cwd,
      })
    case "fake":
      return createFakeSessionCatalog(
        driver.session,
        fakeSceneOf(driver.scenes, slot),
        workplace.cwd,
        context.now,
      )
    default:
      return driver satisfies never
  }
}
