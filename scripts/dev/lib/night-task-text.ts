// 夜間のクラウドに渡す候補を `tw status` の出力から選び、`tw show` の本文を公開してよい形で読む。

/** `tw status` のタスクの行のうち、候補の判定に使う列。 */
export type NightTaskRow = {
  readonly id: string
  readonly summary: string
  readonly workRepository?: string
  /** 完了を待つ相手の ID。空なら着手できるか、着手済み。 */
  readonly waitsFor: readonly string[]
}

const NO_VALUE = "-"
const BLOCKED_PREFIX = "BLOCKED:"

/**
 * 渡す候補の行を、着手の順に返す。候補は `loopable` が Y で、着手できるか、`worktree`（作業ツリーの名前）で着手済みか、
 * ほかのタスクの完了を待つもの。着手済みを先に並べるので、着手のあとに打ち直しても同じ並びになる。
 */
export function readNightTaskRows(status: string, worktree: string): readonly NightTaskRow[] {
  const rows = status
    .split("\n")
    .map((line) => line.split("\t"))
    .filter((columns) => /^[A-Z]+-\d+$/.test(columns[0] ?? "") && columns.length >= 9)
    .map(
      ([id = "", , , loopable, , readiness = "", holder = "", summary = "", repository = ""]) => ({
        loopable: loopable === "Y",
        claimedHere: readiness === "CLAIMED" && holder.split(" ")[0] === worktree,
        ready: readiness === "READY",
        row: {
          id,
          summary,
          ...(repository === NO_VALUE ? {} : { workRepository: repository }),
          waitsFor: readiness.startsWith(BLOCKED_PREFIX)
            ? readiness.slice(BLOCKED_PREFIX.length).split(",")
            : [],
        } satisfies NightTaskRow,
      }),
    )
    .filter(({ loopable }) => loopable)
  return [
    ...rows.filter(({ claimedHere }) => claimedHere),
    ...rows.filter(({ ready }) => ready),
    ...rows.filter(({ row }) => row.waitsFor.length > 0),
  ].map(({ row }) => row)
}

/**
 * 本文の `### 名指すファイル` の箇条書きの先頭に、バッククォートで書かれたパスを返す。
 * `・` で並べたパスはすべて読み、後ろの括弧の中の説明は読まない。
 */
export function readNamedPaths(body: string): readonly string[] {
  const lines = body.split("\n")
  const start = lines.findIndex((line) => line.trim() === "### 名指すファイル")
  if (start === -1) return []
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => /^#{1,3} /.test(line))
  return (end === -1 ? rest : rest.slice(0, end)).flatMap((line) => {
    const paths = /^\s*- (?:`[^`]+`・?)+/.exec(line)?.[0] ?? ""
    return [...paths.matchAll(/`([^`]+)`/g)].map(([, path = ""]) => path)
  })
}

/** ホームの絶対パスを `~` に置き換える。書き出した本文は公開リポジトリに載る。 */
export function hideHomeDirectory(text: string, homeDirectory: string): string {
  return text.replaceAll(homeDirectory, "~")
}
