// 起動したインスタンスの所在の出し方。常駐のサーバと開発用のインスタンスで違うのは、所在のファイルと URL の知らせ方だけ。

import process from "node:process"

import type { Config } from "../server/core/config.ts"
import { INHERITED_LOCK_FD } from "../server/resident/adapter/resident-launch.ts"
import {
  adoptServerPlace,
  defaultServerPlace,
  type HeldServerPlace,
  holdServerPlace,
} from "../server/resident/adapter/server-location-file.ts"
import {
  defaultInstanceLocationDir,
  writeInstanceLocation,
} from "../server/view-server/adapter/instance-location-file.ts"
import type { ServedView } from "./view-delivery.ts"

export type InstancePlace = {
  /** 所在を書き、URL を標準出力に出す。`commit` は起動した cwd の `HEAD`。 */
  readonly publish: (view: ServedView, commit?: string) => void
  /** 所在を消す。書く前に呼ぶと何もしない。 */
  readonly withdraw: () => void
  /** 後継のサーバへ継がせる錠前の fd。 */
  readonly lockFd?: number
}

/** 前面で動く開発用のインスタンス。標準出力は打った端末なので、起動トークン入りの URL を出す。 */
export function developmentPlace(options: {
  readonly cwd: string
  readonly devServer: boolean
  readonly driver: Config["driver"]["kind"]
  readonly reportFailure: (error: unknown) => void
}): InstancePlace {
  let removeLocation: (() => void) | undefined = undefined
  return {
    publish: ({ url, port }, commit) => {
      announce(
        url,
        options.devServer
          ? "  dev server: starts on the first edit under src/browser/, then applies edits live\n"
          : "",
      )
      removeLocation = writeInstanceLocation({
        dir: defaultInstanceLocationDir(),
        location: {
          pid: process.pid,
          port,
          url,
          cwd: options.cwd,
          head: commit,
          ppid: process.ppid,
          driver: options.driver,
        },
        reportFailure: options.reportFailure,
      })
    },
    withdraw: () => {
      removeLocation?.()
    },
  }
}

/** 常駐のサーバ。ほかのサーバが錠前を握っていれば undefined。 */
export async function holdResidentPlace(): Promise<InstancePlace | undefined> {
  const held = await holdServerPlace(defaultServerPlace())
  if (held.kind === "taken") {
    return undefined
  }
  return residentPlace(held.place)
}

/** 前のサーバから引き継ぐ常駐のサーバ。 */
export function adoptResidentPlace(): InstancePlace {
  return residentPlace(adoptServerPlace(defaultServerPlace(), INHERITED_LOCK_FD))
}

/** 標準出力はログなので、URL から起動トークンを除いて出す。 */
function residentPlace(place: HeldServerPlace): InstancePlace {
  return {
    publish: ({ url, port }, commit) => {
      announce(new URL("/", url).href, "")
      place.publish({
        pid: process.pid,
        port,
        url,
        ...(commit === undefined ? {} : { commit }),
      })
    },
    withdraw: place.withdraw,
    lockFd: place.lockFd,
  }
}

// 開発用のインスタンスでは、起動したことと URL が打った端末に残る唯一の出力になる。
function announce(url: string, note: string): void {
  process.stdout.write(`tsukumo is running\n  ${url}\n${note}`)
}
