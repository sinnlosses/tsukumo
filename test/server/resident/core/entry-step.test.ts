import { describe, expect, it } from "vitest"

import {
  decideEntryStep,
  type EntryStep,
  type LaunchedProcess,
} from "../../../../src/server/resident/core/entry-step.ts"
import type { ServerStanding } from "../../../../src/server/resident/core/server-standing.ts"

const LOCATION = { pid: 4321, port: 7327, url: "http://127.0.0.1:7327/?t=架空" }
const ASK: EntryStep = { kind: "ask", location: LOCATION }
const WAIT: EntryStep = { kind: "wait" }
const TIMEOUT: EntryStep = { kind: "fail", reason: "timeout" }

const RUNNING: ServerStanding = { kind: "running", location: LOCATION }
const UNSETTLED: ServerStanding = { kind: "unsettled" }
const ABSENT: ServerStanding = { kind: "absent" }

describe("decideEntryStep", () => {
  it.each<{
    readonly standing: ServerStanding
    readonly launched: LaunchedProcess
    readonly step: EntryStep
    readonly late: EntryStep
  }>([
    { standing: RUNNING, launched: "none", step: ASK, late: ASK },
    { standing: RUNNING, launched: "alive", step: ASK, late: ASK },
    { standing: RUNNING, launched: "exited", step: ASK, late: ASK },
    { standing: UNSETTLED, launched: "none", step: WAIT, late: TIMEOUT },
    { standing: UNSETTLED, launched: "alive", step: WAIT, late: TIMEOUT },
    { standing: UNSETTLED, launched: "exited", step: WAIT, late: TIMEOUT },
    { standing: ABSENT, launched: "none", step: { kind: "start" }, late: TIMEOUT },
    { standing: ABSENT, launched: "alive", step: WAIT, late: TIMEOUT },
    {
      standing: ABSENT,
      launched: "exited",
      step: { kind: "fail", reason: "exited" },
      late: TIMEOUT,
    },
  ])(
    "$standing.kind・起動したプロセス $launched なら $step.kind、上限を過ぎると $late.kind",
    ({ standing, launched, step, late }) => {
      expect(decideEntryStep({ standing, launched, timedOut: false })).toEqual(step)
      expect(decideEntryStep({ standing, launched, timedOut: true })).toEqual(late)
    },
  )
})
