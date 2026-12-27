import { describe, expect, it } from "vitest"

import type { DriverBeginning } from "../../src/server/session-driver/core/hibernation.ts"
import type { SlotWelcomeKeeper } from "../../src/server/welcome-greeting/core/kept-welcome.ts"
import type { WelcomeVisit } from "../../src/server/welcome-greeting/core/welcome-greeting.ts"
import { BUILTIN_SESSION_DEFAULT } from "../../src/shared/session/session-default.ts"
import { BUILTIN_SPEAKING_PACE } from "../../src/shared/session/speaking-pace.ts"
import { wireWelcomeGreeting } from "../../src/wiring/welcome-greeting.ts"
import { characterPackName } from "../fixture/character.ts"
import { NOOP_CHAT_ARCHIVE } from "../fixture/chat.ts"
import { checkedSessionId } from "../fixture/session-id.ts"

/** `replay` が true を返すので、claude へは問い合わせない。 */
async function visitsAfterLaunch(begins: DriverBeginning): Promise<readonly WelcomeVisit[]> {
  const visits: WelcomeVisit[] = []
  const keeper: SlotWelcomeKeeper = {
    noteLaunched: () => ({
      replay: (visit) => {
        visits.push(visit)
        return true
      },
      emit: () => {},
      observe: () => {},
    }),
  }
  const { noteLaunched } = wireWelcomeGreeting(
    {
      now: () => 0,
      driver: { kind: "sdk" },
      chatArchive: NOOP_CHAT_ARCHIVE,
      throwawayQuery: () => {},
    },
    { cwd: "/架空/作業ツリー", inheritedEnv: {} },
    { append: () => {}, readRange: () => [] },
    keeper,
  )
  const restored = Promise.resolve([])

  noteLaunched(
    {
      pack: { name: characterPackName("kagami"), dir: "/架空/kagami" },
      start: { kind: "resume", sessionId: checkedSessionId("fictional-session") },
      begins,
      chat: false,
      sessionDefault: BUILTIN_SESSION_DEFAULT,
      speakingPace: BUILTIN_SPEAKING_PACE,
    },
    () => {},
    restored,
  )
  await restored
  await Promise.resolve()
  return visits
}

describe("wireWelcomeGreeting", () => {
  it.each([
    { begins: "awake", count: 1 },
    { begins: "dormant", count: 0 },
  ] as const)("$begins で始める代は、始めの挨拶を $count 回出す", async ({ begins, count }) => {
    expect(await visitsAfterLaunch(begins)).toHaveLength(count)
  })
})
