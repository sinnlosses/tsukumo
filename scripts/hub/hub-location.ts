// 動いているハブが自分の所在（pid・ポート・鍵入りの URL）を `$TSUKUMO_HOME/hub-location.json` に書き置く。
// 打ち直したハブはこれを読んで、動いているハブに頼むか、新しく起きるかを決める。
// URL には格子のサーバの鍵が付くので、利用者だけが読める権限で書く。

import { mkdirSync, rmSync } from "node:fs"
import { dirname } from "node:path"

import { z } from "zod"

import { writeFileAtomic } from "../../src/server/adapter/lib/atomic-file.ts"
import { readTextFile } from "../../src/server/adapter/lib/optional-file.ts"
import { tsukumoHomePath } from "../../src/server/adapter/tsukumo-home.ts"
import { parseJsonWith } from "../../src/shared/utils/parse-json.ts"
import type { ReopenAnswer, ReopenRequest } from "./reopen-hub.ts"

const HUB_LOCATION_FILE_MODE = 0o600

const hubLocationSchema = z.object({
  pid: z.number().int().positive(),
  port: z.number().int().min(1).max(65535),
  url: z.string(),
})

export type HubLocation = Readonly<z.infer<typeof hubLocationSchema>>

/** `broken` は、あるのに読めないか形が違う所在。 */
type HubLocationRead =
  | { readonly kind: "absent" }
  | { readonly kind: "broken" }
  | { readonly kind: "present"; readonly location: HubLocation }

/** 消す直前に読み直した所在がこれと同じときだけ消す。 */
export type HubLocationExpectation =
  | { readonly kind: "pid"; readonly pid: number }
  | { readonly kind: "broken" }

/** 打ち直したときの行き先。`reopened` は動いているハブが頼みを受けた。`failed` はハブが本文を断った。 */
type HubStart =
  | { readonly kind: "reopened"; readonly url: string }
  | { readonly kind: "start-new" }
  | { readonly kind: "failed"; readonly reason: string }

export function defaultHubLocationPath(): string {
  return tsukumoHomePath("hubLocation")
}

/**
 * 所在を読み、生きているハブが頼みを受ければ `reopened`。所在が無い・古い・壊れていれば消してから `start-new`。
 * 消すときは読んだときの形を `expected` に渡す（あいだに起きた別のハブの所在を消さない）。
 */
export async function resolveHubStart(
  request: ReopenRequest,
  deps: {
    readonly read: () => HubLocationRead
    readonly isAlive: (pid: number) => boolean
    readonly ask: (location: HubLocation, request: ReopenRequest) => Promise<ReopenAnswer>
    readonly remove: (expected: HubLocationExpectation) => void
  },
): Promise<HubStart> {
  const read = deps.read()
  switch (read.kind) {
    case "absent":
      return { kind: "start-new" }
    case "broken":
      deps.remove({ kind: "broken" })
      return { kind: "start-new" }
    case "present": {
      const { location } = read
      const answer: ReopenAnswer = deps.isAlive(location.pid)
        ? await deps.ask(location, request)
        : { kind: "no-answer" }
      switch (answer.kind) {
        case "accepted":
          return { kind: "reopened", url: location.url }
        case "rejected":
          return { kind: "failed", reason: answer.reason }
        case "no-answer":
          deps.remove({ kind: "pid", pid: location.pid })
          return { kind: "start-new" }
      }
    }
  }
}

/** ホームが無ければ作ってから書く。書けなければ投げる。 */
export function writeHubLocation(path: string, location: HubLocation): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileAtomic(path, JSON.stringify(location), HUB_LOCATION_FILE_MODE)
}

/**
 * 読み直した所在が `expected` のときだけ消す。
 * 消すまでのあいだに起きた別のハブの所在は、pid が違うので消さない。消せなければ投げる。
 */
export function removeHubLocation(path: string, expected: HubLocationExpectation): void {
  if (isExpected(readHubLocation(path), expected)) {
    rmSync(path, { force: true })
  }
}

export function readHubLocation(path: string): HubLocationRead {
  const read = readTextFile(path)
  switch (read.kind) {
    case "absent":
      return { kind: "absent" }
    case "unreadable":
      return { kind: "broken" }
    case "read": {
      const location = parseJsonWith(hubLocationSchema, read.content)
      return location === undefined ? { kind: "broken" } : { kind: "present", location }
    }
  }
}

function isExpected(read: HubLocationRead, expected: HubLocationExpectation): boolean {
  switch (expected.kind) {
    case "pid":
      return read.kind === "present" && read.location.pid === expected.pid
    case "broken":
      return read.kind === "broken"
  }
}
