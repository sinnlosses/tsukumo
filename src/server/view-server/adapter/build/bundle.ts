// ブラウザ側スクリプト（`src/browser/`）と CSS を `vite build` で1本ずつにまとめる。
// 作る口と読む口を分けてある: 作るのは `pnpm run build` だけで、起動は置いてある成果物を読むだけ（`readUiBundle`）。
//
// スクリプトと CSS は1回の `vite build` から出る対。
// CSS Modules（`*.module.css`）はハッシュ化した class 名を JS と CSS の両方へ焼き込むので、別々に組み立てると綴りの違う対ができてしまう。
// 入口はブラウザ側の入口ファイル1つだけで、CSS はそこから import で辿れるもの（`styles/theme.css` と各機能の `*.module.css`）が1本にまとまる。
// スクリプトは入口の1本と、入口から `import()` で分けたチャンクに分かれる（CSS は分けない）。
//
// 対象（部屋・ハブ）ごとに、入口・出す名前・出し先を `UI_TARGETS` から引く。
// 成果物は対象の出し先（部屋は `dist/browser/`）に置く（`.gitignore` してあるので、各自が `pnpm run build` で作る）。
// 組み立てるとき、ソースの指紋を成果物の隣に置く。起動時にいまのソースの指紋と比べ、違えば知らせる（`readUiBundle` の `outdated`）。
// 古くても画面は動くので止めはしない。
//
// `vite build` を起こすのは `runViteBuild`。

import { createHash } from "node:crypto"
import { readdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { bundledFilePath } from "../../../adapter/bundled-path.ts"
import { isMissingFileError } from "../../../adapter/lib/missing-file-error.ts"
import type { SourceFingerprint } from "../../core/source-drift.ts"
import { sourceFingerprint } from "./source-fingerprint.ts"
import { UI_TARGETS, type UiTarget } from "./ui-target.ts"
import { runViteBuild } from "./vite-build.ts"

/** `import()` で分けたチャンクの拡張子。Vite の設定の `chunkFileNames` に合わせる。 */
const CHUNK_FILE_EXTENSION = ".js"

/** 組み立てたときのソースの指紋を置くファイル（`.js` でないのでチャンクに数えない）。 */
const SOURCE_FINGERPRINT_FILE_NAME = "source-fingerprint.txt"

/**
 * ブラウザ側のソースの配置先。組み立ての入口であり、指紋に入る配置先の1つでもある。
 */
export const UI_SOURCE_DIR_RELATIVE_PATH: readonly string[] = ["src", "browser"]

/**
 * 成果物の指紋に入るソースの配置先で、`src/browser/` は `src/shared/` を
 * import している。
 */
const BUNDLED_SOURCE_DIR_RELATIVE_PATHS: readonly (readonly string[])[] = [
  UI_SOURCE_DIR_RELATIVE_PATH,
  ["src", "shared"],
]

/** 組み立てた1組。片方だけ配らない（class 名が食い違う）。 */
export type UiBundle = {
  /** 本文は UTF-8 のバイト列のまま持つ（文字列にすると V8 の中で2バイトの文字列になり、約2倍になる）。 */
  readonly uiScript: Buffer
  readonly styleSheet: Buffer
  /** 入口から `import()` で分けたチャンク（出し先のファイル名 → 中身）。配ってよい名前はこの鍵だけ。 */
  readonly chunks: ReadonlyMap<string, Buffer>
  /** 対の中身から決めた ETag（引用符つき）。どれか1本でも変われば変わる。 */
  readonly etag: string
}

/**
 * 組み立ての結果。失敗したときは必ず理由が付く形（直和）にしてあるのは、
 * 「組み立てられなかったが理由が分からない」状態を型から消すため。
 *
 * `reason` に入るのは `vite build` の出力（リポジトリ内のパスと、そこに書いたソースの断片）。
 * 利用者と Claude の会話は通らないので `docs/coding-standards.md`「会話内容の扱い」の
 * 対象ではなく、ターミナルにそのまま出してよい。逆に、ここに SDK のイベントや transcript から
 * 来た値を混ぜてはならない。
 */
export type BundleResult =
  | { readonly kind: "ok"; readonly bundle: UiBundle }
  | { readonly kind: "failed"; readonly reason: string }

/**
 * 置いてある成果物を読んだ結果。読めたときは古いかどうかも一緒に返す。
 * 古さは「配れない理由」ではなく「配るけれど知らせること」なので、失敗の側には寄せない。
 */
export type StoredBundleResult =
  | { readonly kind: "ok"; readonly bundle: UiBundle; readonly outdated: boolean }
  | { readonly kind: "missing"; readonly reason: string }

/** `target` の成果物の保存先（絶対パス）。起こす場所（cwd）には依存しない。 */
export function builtUiDir(target: UiTarget): string {
  return bundledFilePath(...UI_TARGETS[target].builtDir)
}

/**
 * `builtDir` にある `target` の成果物を読む。`vite build` は起こさない（起動の経路はここだけを通る）。
 * 無ければ起動時の前提不足として扱えるよう、`pnpm run build` を促す理由を添えて失敗を返す。
 */
export async function readUiBundle(
  target: UiTarget,
  builtDir: string = builtUiDir(target),
): Promise<StoredBundleResult> {
  const bundle = await readPair(target, builtDir)
  if (bundle.kind !== "read") {
    return {
      kind: "missing",
      reason: `${builtDir} にスクリプトと CSS の対が無い（pnpm run build で作る）`,
    }
  }

  return { kind: "ok", bundle: bundle.value, outdated: await isOutdated(builtDir) }
}

/** 組み立て物の1本と、配るときの種類。 */
type BundledFile = {
  readonly content: Buffer
  readonly contentType: "text/javascript" | "text/css"
}

/** `target` の出す名前で `bundle` から1本を引く。入口・CSS・チャンクのどれでもない名前は undefined（配らない）。 */
export function bundledFileOf(
  target: UiTarget,
  bundle: UiBundle,
  name: string,
): BundledFile | undefined {
  const { script, style } = UI_TARGETS[target]
  if (name === style) {
    return { content: bundle.styleSheet, contentType: "text/css" }
  }
  const content = name === script ? bundle.uiScript : bundle.chunks.get(name)
  return content === undefined ? undefined : { content, contentType: "text/javascript" }
}

/**
 * `target` の入口を組み立てて `outDir` に置き、置いたものを読んで返す。
 * JSX は `@vitejs/plugin-react` が変換し、CSS Modules は `vite build` が class 名をハッシュ化して JS 側の対応表に入れる。
 */
export async function buildUiBundle(target: UiTarget, outDir: string): Promise<BundleResult> {
  // 組み立てる前に取る。組み立て中にソースが変わっても、次の起動で古いと分かる。
  const fingerprint = await bundledSourceFingerprint()
  const result = await bundleWithVite(
    target,
    bundledFilePath(...UI_SOURCE_DIR_RELATIVE_PATH),
    outDir,
  )
  if (result.kind === "ok" && fingerprint.kind === "known") {
    await writeFile(join(outDir, SOURCE_FINGERPRINT_FILE_NAME), fingerprint.hash)
  }
  return result
}

/**
 * {@link BUNDLED_SOURCE_DIR_RELATIVE_PATHS} の下の指紋。どれか1つでも読めなければ `unavailable`。
 * 見るのはそこだけで、依存（`node_modules`）や tsconfig の変化は拾わない。そこまで見るなら
 * 組み立て直すほうが早いので、気づく口として割り切っている。
 */
export async function bundledSourceFingerprint(): Promise<SourceFingerprint> {
  const fingerprints = await Promise.all(
    BUNDLED_SOURCE_DIR_RELATIVE_PATHS.map((segments) =>
      sourceFingerprint(bundledFilePath(...segments), []),
    ),
  )
  const hashes = fingerprints.flatMap((fingerprint) =>
    fingerprint.kind === "known" ? [fingerprint.hash] : [],
  )
  return hashes.length === fingerprints.length
    ? { kind: "known", hash: hashes.join(":") }
    : { kind: "unavailable" }
}

/**
 * `sourceDir` の入口を `vite build` で `outDir` へまとめ、出た対の中身を返す。
 * 失敗（プロセスの異常終了・出力が揃わない）のときは理由を添えて返す。
 */
async function bundleWithVite(
  target: UiTarget,
  sourceDir: string,
  outDir: string,
): Promise<BundleResult> {
  const failure = await runViteBuild(target, sourceDir, outDir)
  if (failure !== undefined) {
    return failure
  }

  const bundle = await readPair(target, outDir)
  return bundle.kind === "read"
    ? { kind: "ok", bundle: bundle.value }
    : { kind: "failed", reason: "vite build がスクリプトと CSS の対を出さなかった" }
}

/** ファイルを読んだ結果。無い（ENOENT）と読めない（それ以外）を分ける。 */
type Reading<T> =
  | { readonly kind: "read"; readonly value: T }
  | { readonly kind: "missing" }
  | { readonly kind: "unavailable" }

type Unread = Exclude<Reading<never>, { readonly kind: "read" }>

function isUnread<T>(reading: Reading<T>): reading is Reading<T> & Unread {
  return reading.kind !== "read"
}

async function attemptRead<T>(read: () => Promise<T>): Promise<Reading<T>> {
  try {
    return { kind: "read", value: await read() }
  } catch (error) {
    return isMissingFileError(error) ? { kind: "missing" } : { kind: "unavailable" }
  }
}

/**
 * 保存先から `target` の入口と CSS を読む。どちらかが
 * 無ければ読めた扱いにしない（対で配れないものを「組み上がった」と呼ばない）。保存先そのものが
 * 無いときも同じ。入口以外の `.js` はチャンクとして名前ごと読む。
 */
async function readPair(target: UiTarget, dir: string): Promise<Reading<UiBundle>> {
  const { script, style } = UI_TARGETS[target]
  const [uiScript, styleSheet, chunks] = await Promise.all([
    attemptRead(() => readFile(join(dir, script))),
    attemptRead(() => readFile(join(dir, style))),
    readChunks(dir, script),
  ])
  if (uiScript.kind !== "read") {
    return uiScript
  }
  if (styleSheet.kind !== "read") {
    return styleSheet
  }
  if (chunks.kind !== "read") {
    return chunks
  }

  return {
    kind: "read",
    value: {
      uiScript: uiScript.value,
      styleSheet: styleSheet.value,
      chunks: chunks.value,
      etag: bundleEtag(uiScript.value, styleSheet.value, chunks.value),
    },
  }
}

function bundleEtag(
  uiScript: Buffer,
  styleSheet: Buffer,
  chunks: ReadonlyMap<string, Buffer>,
): string {
  const hash = createHash("sha1")
  for (const part of [uiScript, styleSheet, ...[...chunks].flat()]) {
    hash.update(part).update("\0")
  }
  return `"${hash.digest("hex")}"`
}

/** 保存先の直下にある、入口 `script` 以外の `.js`（名前 → 中身）。1つでも読めなければ読めた扱いにしない。 */
async function readChunks(
  dir: string,
  script: string,
): Promise<Reading<ReadonlyMap<string, Buffer>>> {
  const names = await attemptRead(() => readdir(dir))
  if (names.kind !== "read") {
    return names
  }

  const chunkNames = names.value.filter(
    (name) => name.endsWith(CHUNK_FILE_EXTENSION) && name !== script,
  )
  const contents = await Promise.all(
    chunkNames.map((name) => attemptRead(() => readFile(join(dir, name)))),
  )
  const unread = contents.find(isUnread)
  if (unread !== undefined) {
    return unread
  }
  const entries = chunkNames.flatMap((name, index) => {
    const content = contents[index]
    return content?.kind === "read" ? [[name, content.value] as const] : []
  })
  return { kind: "read", value: new Map(entries) }
}

async function isOutdated(builtDir: string): Promise<boolean> {
  const [stored, current] = await Promise.all([
    attemptRead(async () =>
      (await readFile(join(builtDir, SOURCE_FINGERPRINT_FILE_NAME), "utf8")).trim(),
    ),
    bundledSourceFingerprint(),
  ])
  return isBundleOutdated(stored, current)
}

/**
 * 成果物が、いまのソースから組み立てたものでないか。時刻でなく中身の指紋で比べる
 * （`git checkout` で時刻だけ動いても、中身が同じなら古いと言わない）。
 *
 * 成果物に指紋が無い（組み立てが指紋を埋める前の成果物・消えた・読めない）ときは古いとする。
 * いまのソースを読めなかったときは比べられないので古いと言わない
 * （「分からない」を「古い」に寄せると、出どころの怪しい警告が毎回出て読まれなくなる）。
 */
function isBundleOutdated(
  storedFingerprint: Reading<string>,
  currentFingerprint: SourceFingerprint,
): boolean {
  if (storedFingerprint.kind !== "read") {
    return true
  }
  return currentFingerprint.kind === "known" && storedFingerprint.value !== currentFingerprint.hash
}
