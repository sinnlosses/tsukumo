// 地図を前回見終えた時点の記憶。ファイルに触るのはここだけで、置き場は `~/.tsukumo/architecture-map-viewed.json`。
// 入るのは作業ディレクトリごとのコミット（SHA）だけで、コミットの題・差分・作者・会話は入らない。

import { z } from "zod"

import { versionedJsonFile } from "../../adapter/lib/json-file.ts"
import { tsukumoHomePath } from "../../adapter/tsukumo-home.ts"

/** ファイルの形の版。形を変えたら上げ、古いファイルと見分ける。 */
const VIEWED_BASE_FORMAT_VERSION = 1 satisfies number

/** 覚える作業ディレクトリの数。超えたら古いものから落とす。 */
const VIEWED_BASE_LIMIT = 8

const viewedBaseSchema = z.object({
  entries: z.array(z.object({ cwd: z.string(), commit: z.string() })),
})

/** 前回見終えたコミットの記憶。 */
export type ViewedBase =
  | { readonly kind: "known"; readonly commit: string }
  | { readonly kind: "none" }

/** 作業ディレクトリで前回見終えたコミット。ファイルが無い・壊れている・版や形が違う・その作業ディレクトリの組が無いときは `none`。 */
export function readViewedBase(
  cwd: string,
  path: string = tsukumoHomePath("architectureMapViewed"),
): ViewedBase {
  const entry = viewedBaseFile(path)
    .read()
    ?.entries.find((candidate) => candidate.cwd === cwd)
  return entry === undefined ? { kind: "none" } : { kind: "known", commit: entry.commit }
}

/** 作業ディレクトリの基準を先頭に置き、上限を超えた古い組を落として丸ごと書く。書けたら true。 */
export function writeViewedBase(
  cwd: string,
  commit: string,
  path: string = tsukumoHomePath("architectureMapViewed"),
): boolean {
  const file = viewedBaseFile(path)
  const others = (file.read()?.entries ?? []).filter((entry) => entry.cwd !== cwd)
  return file.write({ entries: [{ cwd, commit }, ...others].slice(0, VIEWED_BASE_LIMIT) })
}

function viewedBaseFile(path: string) {
  return versionedJsonFile({
    version: VIEWED_BASE_FORMAT_VERSION,
    schema: viewedBaseSchema,
    path,
  })
}
