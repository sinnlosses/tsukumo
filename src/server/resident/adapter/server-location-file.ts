// 常駐のサーバの錠前（`server-location.lock`）と所在（`server-location.json`）。
// サーバが居るかは錠前で決める。所在を書く・消すのは錠前を握ったサーバだけで、読む側は何も消さない。
// 錠前のファイルは消さない。握ったまま消すと、同じ名前の別のファイルを2つめのサーバが握れる。
// 錠前の効かない OS では、所在の pid のプロセスが生きているかだけで決める。

import { mkdirSync, rmSync } from "node:fs"
import { dirname } from "node:path"
import { setTimeout as delay } from "node:timers/promises"

import { z } from "zod"

import { writeFileAtomic } from "../../adapter/lib/atomic-file.ts"
import { readJsonFile } from "../../adapter/lib/json-file.ts"
import {
  adoptOwnerLock,
  inspectOwnerLock,
  ownerLocksWork,
  tryHoldOwnerLock,
} from "../../adapter/lib/owner-lock.ts"
import { isProcessAlive } from "../../adapter/lib/process-alive.ts"
import { tsukumoHomePath } from "../../adapter/tsukumo-home.ts"
import type { ServerLocation, ServerStanding } from "../core/server-standing.ts"

const SERVER_LOCATION_FILE_MODE = 0o600

const HOLD_ATTEMPTS = 10
const HOLD_INTERVAL_MS = 50

const serverLocationSchema = z.object({
  pid: z.number().int().positive(),
  port: z.number().int().min(0).max(65535),
  url: z.string(),
  commit: z.string().optional(),
}) satisfies z.ZodType<ServerLocation>

type ServerPlace = { readonly locationPath: string; readonly lockPath: string }

/** 所在と錠前のファイル（ホームの下）。 */
export function defaultServerPlace(): ServerPlace {
  return {
    locationPath: tsukumoHomePath("serverLocation"),
    lockPath: tsukumoHomePath("serverLocationLock"),
  }
}

/** 錠前を握ったサーバの、所在の書き口。錠前はプロセスの終わりまで放さない。 */
export type HeldServerPlace = {
  readonly publish: (location: ServerLocation) => void
  /** 自分の書いた所在を消す。書く前に呼ぶと、前のサーバの所在を消さずに何もしない。 */
  readonly withdraw: () => void
  /** 握っている錠前の fd。後継のサーバの標準入出力の並びに加えて継がせる。錠前の効かない OS では無い。 */
  readonly lockFd?: number
}

/**
 * 錠前を握り、残っている古い所在を消す。
 * `readServerStanding` の一瞬の共有の錠にも負けるので、短い間隔で試し直してから、動いていると決める。
 */
export async function holdServerPlace(
  place: ServerPlace,
): Promise<
  { readonly kind: "held"; readonly place: HeldServerPlace } | { readonly kind: "taken" }
> {
  mkdirSync(dirname(place.lockPath), { recursive: true })
  const lock = await holdLock(place)
  if (lock.kind === "taken") {
    return lock
  }
  rmSync(place.locationPath, { force: true })
  return { kind: "held", place: writablePlace(place, lock.fd) }
}

/** 前のサーバから継いだ錠前で所在を持つ。前のサーバの所在は、前のサーバが消すまで残す。 */
export function adoptServerPlace(place: ServerPlace, inheritedLockFd: number): HeldServerPlace {
  return writablePlace(place, ownerLocksWork() ? adoptOwnerLock(inheritedLockFd) : undefined)
}

export function readServerStanding(place: ServerPlace): ServerStanding {
  if (!ownerLocksWork()) {
    return locatedStanding(place) ?? { kind: "absent" }
  }
  return inspectOwnerLock(place.lockPath) === "held"
    ? (locatedStanding(place) ?? { kind: "unsettled" })
    : { kind: "absent" }
}

function writablePlace(place: ServerPlace, lockFd?: number): HeldServerPlace {
  let published = false
  return {
    publish: (location) => {
      writeFileAtomic(place.locationPath, JSON.stringify(location), SERVER_LOCATION_FILE_MODE)
      published = true
    },
    withdraw: () => {
      if (published) {
        rmSync(place.locationPath, { force: true })
      }
    },
    ...(lockFd === undefined ? {} : { lockFd }),
  }
}

async function holdLock(
  place: ServerPlace,
): Promise<{ readonly kind: "held"; readonly fd?: number } | { readonly kind: "taken" }> {
  if (!ownerLocksWork()) {
    return { kind: locatedStanding(place) === undefined ? "held" : "taken" }
  }
  for (let attempt = 1; ; attempt += 1) {
    const fd = tryHoldOwnerLock(place.lockPath)
    if (fd !== undefined) {
      return { kind: "held", fd }
    }
    if (attempt === HOLD_ATTEMPTS) {
      return { kind: "taken" }
    }
    await delay(HOLD_INTERVAL_MS)
  }
}

/** 所在があり、その pid のプロセスが生きているときだけ `running`。 */
function locatedStanding(place: ServerPlace): ServerStanding | undefined {
  const parsed = serverLocationSchema.safeParse(readJsonFile(place.locationPath))
  return parsed.success && isProcessAlive(parsed.data.pid)
    ? { kind: "running", location: parsed.data }
    : undefined
}
