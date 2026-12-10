// 作業ディレクトリの地図のファイルを読み、選んだ縮尺・箱の図にして画面への応答の形にする。
// 図に出る箱の `links.adr` のファイルは、ここで読んで番号と題にする。
// 地図のファイルと git の索引の刻印が変わらないあいだは、選び方ごとの図の計算を使い回す。

import { readFile } from "node:fs/promises"
import { isAbsolute, matchesGlob, relative, resolve } from "node:path"
import { setImmediate } from "node:timers/promises"

import type {
  MapBoxIndexResponse,
  MapSelection,
  MapViewAdr,
  MapViewBox,
  MapViewResponse,
} from "../../../shared/architecture-map/map-view.ts"
import { adrEntryOf } from "../core/map-adr.ts"
import { mapBoxIndexOf } from "../core/map-box.ts"
import { type ChangeCommit, changeFrequencyOf } from "../core/map-change-frequency.ts"
import { entrypointsWithin } from "../core/map-entrypoint.ts"
import { fileCountOf } from "../core/map-file-count.ts"
import { mapViewOf } from "../core/map-view.ts"
import { readArchitectureMapFile, stampArchitectureMapFile } from "./architecture-map-file.ts"

/** git の管理下のファイルの一覧。空は「数えられない」とみなす。 */
export type ListFiles = () => Promise<readonly string[]>

/** 直近の commit の並び。`uncounted` は「数えられない」。 */
export type ChangeLog =
  | { readonly kind: "read"; readonly commits: readonly ChangeCommit[] }
  | { readonly kind: "uncounted" }

/** 地図の `source.commit` を渡して読む。 */
export type ReadChangeLog = (sourceCommit: string) => Promise<ChangeLog>

export type MapViewPorts = {
  readonly listFiles: ListFiles
  /** `listFiles` が読む git の索引の刻印。一覧が変わりうるときに変わる。 */
  readonly stampFiles: () => Promise<string>
  readonly readChangeLog: ReadChangeLog
}

/** 選んだ図を引く。`signal` が止まると、その呼び出しは `AbortError` で抜ける。 */
export type MapViewReader = (
  selection: MapSelection,
  signal?: AbortSignal,
) => Promise<MapViewResponse>

/** 使い回す図の計算の結果。ADR の題はまだ載せない。 */
type ViewRun = {
  readonly response: MapViewResponse
  /** 一覧と履歴の両方を数えられた回だけ使い回す。 */
  readonly reusable: boolean
}

/** 同じ選び方の呼び出しが共有する計算。待ち手が全員抜けたら `controller` で止める。 */
type SharedRun = {
  readonly result: Promise<ViewRun>
  readonly controller: AbortController
  waiters: number
}

/** 刻印1つぶんの、選び方ごとの計算の表。 */
type Generation = {
  readonly stamp: string
  readonly runs: Map<string, SharedRun>
}

export function createMapViewReader(cwd: string, ports: MapViewPorts): MapViewReader {
  let generation: Generation = { stamp: "", runs: new Map() }
  return async (selection, signal) => {
    signal?.throwIfAborted()
    const stamp = await stampOf(cwd, ports)
    if (generation.stamp !== stamp) {
      generation = { stamp, runs: new Map() }
    }
    const run = await joinRun(
      generation.runs,
      selectionKeyOf(selection),
      (inner) => computeView(cwd, selection, ports, inner),
      signal,
    )
    return withAdrsOf(cwd, run.response)
  }
}

export async function readMapBoxes(cwd: string): Promise<MapBoxIndexResponse> {
  const read = await readArchitectureMapFile(cwd)
  return read.kind === "map" ? { kind: "ready", boxes: mapBoxIndexOf(read.map) } : read
}

async function stampOf(cwd: string, ports: MapViewPorts): Promise<string> {
  const map = await stampArchitectureMapFile(cwd)
  return `${map}|${await ports.stampFiles()}`
}

function selectionKeyOf(selection: MapSelection): string {
  return selection.kind === "level" ? `level:${selection.level}` : `focus:${selection.box}`
}

/** 表にある計算に待ち手として加わる（無ければ始める）。自分の `signal` が止まれば自分だけ抜ける。 */
function joinRun(
  runs: Map<string, SharedRun>,
  key: string,
  start: (signal: AbortSignal) => Promise<ViewRun>,
  signal?: AbortSignal,
): Promise<ViewRun> {
  signal?.throwIfAborted()
  const run = runs.get(key) ?? startRun(runs, key, start)
  run.waiters += 1
  if (signal === undefined) {
    return run.result
  }
  return new Promise((deliver, reject) => {
    const leave = () => {
      run.waiters -= 1
      if (run.waiters === 0) {
        forgetRun(runs, key, run)
        run.controller.abort()
      }
      reject(signal.reason)
    }
    signal.addEventListener("abort", leave, { once: true })
    run.result.then(
      (value) => {
        signal.removeEventListener("abort", leave)
        deliver(value)
      },
      (error: unknown) => {
        signal.removeEventListener("abort", leave)
        reject(error)
      },
    )
  })
}

/** 計算を始めて表に置く。投げた・止まった・数えられなかった計算は表から外す。 */
function startRun(
  runs: Map<string, SharedRun>,
  key: string,
  start: (signal: AbortSignal) => Promise<ViewRun>,
): SharedRun {
  const controller = new AbortController()
  const run: SharedRun = { result: start(controller.signal), controller, waiters: 0 }
  runs.set(key, run)
  run.result.then(
    (value) => {
      if (!value.reusable) {
        forgetRun(runs, key, run)
      }
    },
    () => forgetRun(runs, key, run),
  )
  return run
}

/** 表の項がこの計算のときだけ外す（後から置かれた計算を消さない）。 */
function forgetRun(runs: Map<string, SharedRun>, key: string, run: SharedRun): void {
  if (runs.get(key) === run) {
    runs.delete(key)
  }
}

/** 地図を読み、図の箱ごとに入口・ファイル数・変更の頻度を載せる。箱のあいだでループを譲り、止まっていれば抜ける。 */
async function computeView(
  cwd: string,
  selection: MapSelection,
  ports: MapViewPorts,
  signal: AbortSignal,
): Promise<ViewRun> {
  const read = await readArchitectureMapFile(cwd)
  if (read.kind !== "map") {
    return { response: read, reusable: true }
  }
  const response = mapViewOf(read.map, selection)
  if (response.kind !== "ready") {
    return { response, reusable: true }
  }
  const files = await ports.listFiles()
  await yieldTurn(signal)
  const changeLog = await ports.readChangeLog(read.map.source.commit)
  const boxes: MapViewBox[] = []
  for (const box of response.view.boxes) {
    await yieldTurn(signal)
    boxes.push(withChangeFrequency(withFileCount(withEntrypoints(box), files), changeLog))
  }
  return {
    response: { ...response, view: { ...response.view, boxes } },
    reusable: files.length > 0 && changeLog.kind === "read",
  }
}

async function yieldTurn(signal: AbortSignal): Promise<void> {
  await setImmediate()
  signal.throwIfAborted()
}

function withFileCount(box: MapViewBox, files: readonly string[]): MapViewBox {
  if (box.external || files.length === 0) {
    return box
  }
  return { ...box, fileCount: fileCountOf(box.paths, files, matchesGlob) }
}

function withEntrypoints(box: MapViewBox): MapViewBox {
  if (box.entrypoints === undefined) {
    return box
  }
  const { entrypoints, ...rest } = box
  const within = entrypointsWithin(box.paths, entrypoints, matchesGlob)
  return within.length === 0 ? rest : { ...rest, entrypoints: within }
}

function withChangeFrequency(box: MapViewBox, log: ChangeLog): MapViewBox {
  if (box.external || log.kind === "uncounted") {
    return box
  }
  return { ...box, changeFrequency: changeFrequencyOf(box.paths, log.commits, matchesGlob) }
}

/** ADR の題は使い回さず、呼び出しのたびに読む。 */
async function withAdrsOf(cwd: string, response: MapViewResponse): Promise<MapViewResponse> {
  if (response.kind !== "ready") {
    return response
  }
  const boxes = await Promise.all(response.view.boxes.map((box) => withAdrs(cwd, box)))
  return { ...response, view: { ...response.view, boxes } }
}

async function withAdrs(cwd: string, box: MapViewBox): Promise<MapViewBox> {
  const paths = box.links?.adr ?? []
  if (paths.length === 0) {
    return box
  }
  const adrs: readonly MapViewAdr[] = await Promise.all(
    paths.map(async (path) => adrEntryOf(path, await readInside(cwd, path))),
  )
  return { ...box, adrs }
}

/** 作業ディレクトリの中のファイルだけを読む。外を指す・読めないときは undefined。 */
async function readInside(cwd: string, path: string): Promise<string | undefined> {
  const target = resolve(cwd, path)
  const fromCwd = relative(cwd, target)
  if (fromCwd.startsWith("..") || isAbsolute(fromCwd)) {
    return undefined
  }
  try {
    return await readFile(target, "utf8")
  } catch {
    // 読めない ADR はパスをそのまま出す（地図の図は引ける）
    return undefined
  }
}
