// 動いている tsukumo が自分の所在を `$TSUKUMO_HOME/instance-location/<pid>.json` に書き置く。
// 手元の道具はこのファイルを読んで、ポートの走査や stdout の拾い読みなしに tsukumo を見つける。
// URL には起動トークンが付くので、利用者だけが読める権限で書く。

import { mkdirSync, rmSync } from "node:fs"
import { join } from "node:path"

import { z } from "zod"

import { writeFileAtomic } from "../../adapter/lib/atomic-file.ts"
import { tsukumoHomePath } from "../../adapter/tsukumo-home.ts"

/** 所在のファイルの権限（利用者だけが読み書きできる）。 */
const INSTANCE_LOCATION_FILE_MODE = 0o600

/** 所在のファイルの形。 */
export const instanceLocationSchema = z.object({
  pid: z.number().int().positive(),
  port: z.number().int().min(0).max(65535),
  url: z.string(),
  cwd: z.string(),
  /** 起動時の `git rev-parse HEAD`。読めなければ欠く（書かれない）ので、欠けも `undefined` の値で持つ。 */
  head: z
    .string()
    .optional()
    .transform((head) => head),
  /** 所在を書いたプロセスの `process.ppid`。古いファイルは欠く。 */
  ppid: z
    .number()
    .int()
    .positive()
    .optional()
    .transform((ppid) => ppid),
  /** 所在を書いたプロセスのセッションドライバ。古いファイルは欠く。 */
  driver: z
    .enum(["sdk", "fake"])
    .optional()
    .transform((driver) => driver),
})

/** 動いている tsukumo の所在。 */
export type InstanceLocation = Readonly<z.infer<typeof instanceLocationSchema>>

/** 所在のファイルの置き場（ホームの下）。 */
export function defaultInstanceLocationDir(): string {
  return tsukumoHomePath("instanceLocation")
}

/**
 * 所在のファイルを書く。書けなかった失敗は投げずに `reportFailure` へ渡す。
 * 返す関数が、書いたファイルを消す（プロセスを閉じるとき）。
 */
export function writeInstanceLocation(options: {
  readonly dir: string
  readonly location: InstanceLocation
  readonly reportFailure: (error: unknown) => void
}): () => void {
  const path = join(options.dir, `${String(options.location.pid)}.json`)
  try {
    mkdirSync(options.dir, { recursive: true })
    writeFileAtomic(path, JSON.stringify(options.location), INSTANCE_LOCATION_FILE_MODE)
  } catch (error) {
    options.reportFailure(error)
  }
  return () => {
    try {
      rmSync(path, { force: true })
    } catch (error) {
      options.reportFailure(error)
    }
  }
}
