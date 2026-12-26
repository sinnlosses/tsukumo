import { describe, expect, it } from "vitest"

import { FEATURE_REGISTRY } from "../../scripts/shared/feature-registry.ts"
import { findFeatureCycle } from "./feature-graph.ts"
import {
  PENDING_READERS,
  pendingBrowserReaderFiles,
  pendingServerReaderFiles,
} from "./pending-reader-table.ts"
import {
  listSourceFiles,
  readSourceFile,
  relativeImportSpecifiers,
  resolveRelativeImport,
  SRC_ROOT,
} from "./source-file.ts"

const SHARED_FEATURES = FEATURE_REGISTRY.sharedFeatures
type SharedFeature = (typeof SHARED_FEATURES)[number]

// shared/ の直下に置いてよいファイル（docs/architecture.md「shared の機能」の「shared の直下」）。
// どの機能にも属さないプロトコルの4つだけ。
const SHARED_ROOT_FILES: ReadonlySet<string> = new Set([
  "frame.ts",
  "frame-error-reason.ts",
  "command.ts",
  "rpc.ts",
])

// `shared` の下に置いてよいディレクトリ（直下のファイルのほかに）。`contract/` は機能ごとの契約の
// 配置先、`lib/` と `utils/` は docs/architecture.md「`lib/` と `utils/` に置く基準」、残りは
// shared の機能の一覧（`SHARED_FEATURES`。サーバの機能の一覧の部分集合であることは `satisfies` で
// 検査してある）。
const SHARED_DIRECTORIES: ReadonlySet<string> = new Set([
  "contract",
  "lib",
  "utils",
  ...SHARED_FEATURES,
])

const PENDING_BROWSER_READER_FILES = pendingBrowserReaderFiles(PENDING_READERS)
const PENDING_SERVER_READER_FILES = pendingServerReaderFiles(PENDING_READERS)

const PENDING_TABLE_GUIDE =
  'browser の読み手が後続で付く新部品は test/architecture/pending-reader-table.ts の PENDING_READERS に { file, missingReader: "browser", reason, removeWhen } の行で足す（読み手が付いたら行を外す）。server の読み手が後続で付く新部品は { file, missingReader: "server", reason, removeWhen } の行で足す'

describe("shared/ の機能どうしの import", () => {
  it("shared/ の直下のファイルは frame.ts・frame-error-reason.ts・command.ts・rpc.ts だけ", () => {
    const offenders = listSourceFiles(SRC_ROOT).filter(
      (relPath) =>
        relPath.startsWith("shared/") &&
        relPath.split("/").length === 2 &&
        !SHARED_ROOT_FILES.has(relPath.split("/")[1] ?? ""),
    )

    expect(offenders).toEqual([])
  })

  it("shared の下のディレクトリは contract/・lib/・utils/ と shared の機能の一覧だけ", () => {
    const directories = listSourceFiles(SRC_ROOT)
      .filter((relPath) => relPath.startsWith("shared/") && relPath.split("/").length > 2)
      .map((relPath) => relPath.split("/")[1] ?? "")

    expect([...new Set(directories)].filter((name) => !SHARED_DIRECTORIES.has(name))).toEqual([])
  })

  it("shared/<機能>/ の下にサブディレクトリが無い", () => {
    const offenders = listSourceFiles(SRC_ROOT).filter((relPath) => {
      const [top, second, ...rest] = relPath.split("/")
      return (
        top === "shared" && sharedFeatureOf(`${top}/${second}`) !== undefined && rest.length > 1
      )
    })

    expect(offenders).toEqual([])
  })

  it("shared の機能のディレクトリどうしのエッジは循環しない", () => {
    const cycle = findFeatureCycle(sharedFeatureGraph(), SHARED_FEATURES)

    expect(cycle.join(" → ")).toBe("")
  })

  it("shared のファイルは server/ と browser/ の両方から（直接か shared の別ファイル経由で）読まれる", () => {
    const reachableFromServer = sharedFilesReachableFrom("server/")
    const reachableFromBrowser = sharedFilesReachableFrom("browser/")

    const offenders = listSourceFiles(SRC_ROOT)
      .filter((relPath) => relPath.startsWith("shared/"))
      .flatMap((relPath) => {
        const readers = [
          ...(reachableFromServer.has(relPath) || PENDING_SERVER_READER_FILES.has(relPath)
            ? []
            : ["server/"]),
          ...(reachableFromBrowser.has(relPath) || PENDING_BROWSER_READER_FILES.has(relPath)
            ? []
            : ["browser/"]),
        ]
        return readers.length === 0 ? [] : [`src/${relPath} → ${readers.join("・")} から読まれない`]
      })

    expect(offenders.join("\n"), PENDING_TABLE_GUIDE).toBe("")
  })

  it("期限つきの browser の行は、いまも browser から読まれない（読み手が付いたら外す）", () => {
    const reachableFromBrowser = sharedFilesReachableFrom("browser/")

    expect(
      [...PENDING_BROWSER_READER_FILES].filter((relPath) => reachableFromBrowser.has(relPath)),
      "読み手が付いた行は test/architecture/pending-reader-table.ts の PENDING_READERS から外す",
    ).toEqual([])
  })

  it("期限つきの server の行は、いまも server から読まれない（読み手が付いたら外す）", () => {
    const reachableFromServer = sharedFilesReachableFrom("server/")

    expect(
      [...PENDING_SERVER_READER_FILES].filter((relPath) => reachableFromServer.has(relPath)),
      "読み手が付いた行は test/architecture/pending-reader-table.ts の PENDING_READERS から外す",
    ).toEqual([])
  })
})

/** `fromPrefix` で始まるファイルが直接読む `shared/` のファイルと、そこから `shared/` の中の import を辿って届くファイルの集まり。 */
function sharedFilesReachableFrom(fromPrefix: string): ReadonlySet<string> {
  const reached = new Set<string>()
  const queue = listSourceFiles(SRC_ROOT).filter((relPath) => relPath.startsWith(fromPrefix))
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    for (const specifier of relativeImportSpecifiers(readSourceFile(next))) {
      const toPath = resolveRelativeImport(next, specifier)
      if (toPath.startsWith("shared/") && !reached.has(toPath)) {
        reached.add(toPath)
        queue.push(toPath)
      }
    }
  }
  return reached
}

/** `shared/<機能>/` のファイルなら、その機能の名前。直下のファイル・`contract/`・`utils/`・`lib/` は undefined。 */
function sharedFeatureOf(relPath: string): SharedFeature | undefined {
  const [top, second] = relPath.split("/")
  if (top !== "shared") {
    return undefined
  }
  return SHARED_FEATURES.find((name) => name === second)
}

/** `shared/` の機能のファイルから、別の機能のファイルへの相対 import をすべて返す（サーバの `serverFeatureEdges` と同じ形）。 */
function sharedFeatureEdges(): readonly {
  readonly fromFeature: SharedFeature
  readonly toFeature: SharedFeature
}[] {
  return listSourceFiles(SRC_ROOT)
    .filter((relPath) => relPath.startsWith("shared/"))
    .flatMap((fromPath) => {
      const fromFeature = sharedFeatureOf(fromPath)
      if (fromFeature === undefined) {
        return []
      }
      return relativeImportSpecifiers(readSourceFile(fromPath)).flatMap((specifier) => {
        const toPath = resolveRelativeImport(fromPath, specifier)
        const toFeature = sharedFeatureOf(toPath)
        return toFeature !== undefined && toFeature !== fromFeature
          ? [{ fromFeature, toFeature }]
          : []
      })
    })
}

/** shared の機能どうしのエッジをグラフにする（shared は層が1つなので、サーバの `featureGraphOf` と違い層は問わない）。 */
function sharedFeatureGraph(): ReadonlyMap<SharedFeature, ReadonlySet<SharedFeature>> {
  const edges = sharedFeatureEdges()
  return new Map(
    SHARED_FEATURES.map((feature) => [
      feature,
      new Set(edges.filter((edge) => edge.fromFeature === feature).map((edge) => edge.toFeature)),
    ]),
  )
}
