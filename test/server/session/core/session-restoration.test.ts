import { describe, expect, it } from "vitest"

import type { SessionLaunchRequest } from "../../../../src/server/session/core/command-session-port.ts"
import type { SavedSession } from "../../../../src/server/session/core/saved-session.ts"
import { createSessionRegistry } from "../../../../src/server/session/core/session-registry.ts"
import { restoreSessions } from "../../../../src/server/session/core/session-restoration.ts"
import { characterPackName } from "../../../fixture/character.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"
import { createSessionManager, startManagerWithStub } from "../../../fixture/session-manager.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"

type Session = { readonly manager: ReturnType<typeof createSessionManager> }

const FULL: SavedSession = {
  slot: checkedSessionSlot(3),
  cwd: "/架空/A",
  pack: characterPackName("kagami"),
  chat: true,
  sessionId: checkedSessionId("s-3"),
}

const NOT_STARTED: SavedSession = { slot: checkedSessionSlot(1), cwd: "/架空/B", chat: false }

async function restoreRows(
  rows: readonly SavedSession[],
  overrides: Partial<Parameters<typeof restoreSessions<Session>>[0]> = {},
) {
  const sessions = createSessionRegistry<Session>()
  sessions.reserve(rows)
  const launches: SessionLaunchRequest[] = []
  const failures: unknown[] = []
  await restoreSessions<Session>({
    sessions,
    isExistingDirectory: () => Promise.resolve(true),
    isOccupied: () => Promise.resolve(false),
    transcriptPresence: () => Promise.resolve("found"),
    start: (_saved, firstLaunch) => {
      launches.push(firstLaunch)
      return Promise.resolve(startManagerWithStub())
    },
    reportFailure: (error) => failures.push(error),
    ...overrides,
  })
  return { holdings: sessions.holdings(), launches, failures }
}

describe("restoreSessions", () => {
  it("行のパック・モード・ID を持つ最初の代で起こし、ID の無い行は新規で起こす", async () => {
    const { holdings, launches } = await restoreRows([FULL, NOT_STARTED])

    expect(launches).toEqual([
      {
        selection: { by: "restored", name: "kagami" },
        chat: true,
        resume: { by: "id", sessionId: "s-3" },
      },
      { selection: { by: "restored" }, chat: false, resume: { by: "new" } },
    ])
    expect(holdings).toMatchObject([
      { kind: "added", slot: 3 },
      { kind: "added", slot: 1 },
    ])
  })

  it.each([
    {
      reason: "cwd-missing",
      obstacle: { isExistingDirectory: (cwd: string) => Promise.resolve(cwd !== FULL.cwd) },
    },
    { reason: "occupied", obstacle: { isOccupied: () => Promise.resolve(true) } },
    {
      reason: "record-missing",
      obstacle: { transcriptPresence: () => Promise.resolve("missing" as const) },
    },
  ])("$reason の行は起こさずに理由つきで残り、次の件は戻る", async ({ reason, obstacle }) => {
    const { holdings, launches } = await restoreRows([FULL, NOT_STARTED], obstacle)

    expect(holdings).toMatchObject([
      { kind: "unrestored", saved: FULL, reason },
      { kind: "added", slot: 1 },
    ])
    expect(launches).toHaveLength(1)
  })

  it("起こす途中で落ちた件は、作りかけを閉じて行に残し、次の件は戻る", async () => {
    const failure = new Error("架空の起こし損ね")
    const broken = createSessionManager({ launchSession: () => Promise.reject(failure) })
    let closed = 0
    const { holdings, failures } = await restoreRows([FULL, NOT_STARTED], {
      start: ({ slot }) =>
        Promise.resolve(
          slot === FULL.slot
            ? {
                manager: {
                  ...broken,
                  close: () => {
                    closed += 1
                    return broken.close()
                  },
                },
              }
            : startManagerWithStub(),
        ),
    })

    expect(closed).toBe(1)
    expect(failures).toEqual([failure])
    expect(holdings).toMatchObject([
      { kind: "unrestored", saved: FULL, reason: "launch-failed" },
      { kind: "added", slot: 1 },
    ])
  })
})
