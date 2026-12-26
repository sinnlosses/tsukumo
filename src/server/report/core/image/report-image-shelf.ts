// `image` の部品と、質問の選択肢の `preview` に書いた画像の格納先。
// 描いた `report` と登録された質問を受けた時点で書き手のファイルを1回読み、プロセスのメモリにだけ持つ。
// 続きから復元した再生では、記録の集計期間に残った `report` のうち時刻が分かり24時間以内のものだけ、更新時刻がその時刻以前のファイルを読み直して置く。
// 画像には会話の中身が写るので、保存した最終レポートへの写し（ADR 0180）を除いて、tsukumo はどこにも書き出さない。
//
// 鍵は `report` の呼び出しか質問の tool use id と、書かれたままのパスの組（`reportImagePath` と同じ組）。
// 捨てる契機は3つ:
//   - レポートか質問が、記録（集計期間は `MAX_SESSION_STATE_TURNS`）にも答え待ちにも無くなったとき（`releasedImageToolUseIds`）
//   - 持っている画像の合計が `MAX_SHELVED_REPORT_IMAGE_BYTES` を超えたとき（古く置いたものから）
//   - プロセスの終わり

import { sumBy, unique } from "remeda"

import type {
  ReportImageSize,
  UnshelvedImage,
  UnshelvedImageCause,
} from "../../../../shared/report/report-image.ts"
import {
  comparisonSidesOf,
  type ReportOutlineLeaf,
} from "../../../../shared/report/report-outline.ts"
import type { PromptImageMediaType } from "../../../../shared/session-driver/prompt-image.ts"
import type { SessionState } from "../../../../shared/session/session-state.ts"
import { imageSizeOf } from "./image-size.ts"

/** 1枚の上限。これを超えるファイルは読まない。 */
export const MAX_REPORT_IMAGE_BYTES = 5 * 1024 * 1024

/** 格納先に置く画像の合計の上限。 */
const MAX_SHELVED_REPORT_IMAGE_BYTES = 64 * 1024 * 1024

export type ReportImage = {
  readonly mediaType: PromptImageMediaType
  readonly content: Uint8Array
}

export type ReportImageRead =
  | { readonly kind: "read"; readonly image: ReportImage }
  | { readonly kind: "failed"; readonly cause: UnshelvedImageCause }

export type ReadReportImagePath = (path: string) => ReportImageRead

/**
 * 書かれたパスを読む。`notModifiedAfter`（ミリ秒）より後に更新されたファイルは `released` で失敗する。
 * 時刻で絞らないなら `Number.POSITIVE_INFINITY` を渡す。
 */
export type ReadReportImage = (path: string, notModifiedAfter: number) => ReportImageRead

/** `shelve` の結果。`unshelved` は、描く側が最初から「出せない」の札にする画像。 */
export type ShelvedImages = {
  readonly sizes: readonly ReportImageSize[]
  readonly unshelved: readonly UnshelvedImage[]
}

export type ReportImageShelf = {
  /**
   * 1つの tool use id が指す画像を読んで置く（同じパスは1回だけ読む）。
   * 合計が上限を超えるあいだ、いま置いた id を除いて古く置いたものから捨てる。
   * 返すのは、読めた画像のうち寸法を測れたものの寸法と、読めなかった・寸法を測れなかったパスと原因。
   */
  readonly shelve: (
    toolUseId: string,
    paths: readonly string[],
    read: ReadReportImagePath,
  ) => ShelvedImages
  /** 鍵が指す画像。棚に無ければ undefined（配る側が 404 にする）。 */
  readonly find: (toolUseId: string, path: string) => ReportImage | undefined
  /** id ごとの画像をまとめて捨てる（棚に無い id は黙って無視する）。 */
  readonly release: (toolUseIds: readonly string[]) => void
}

export function createReportImageShelf(): ReportImageShelf {
  // `Map` は入れた順を保つので、先頭がいちばん古く置いたもの。
  const shelved = new Map<string, ReadonlyMap<string, ReportImage>>()

  return {
    shelve: (toolUseId, paths, read) => {
      const reads = unique(paths).map((path) => ({ path, result: read(path) }))
      const images = new Map(
        reads.flatMap(({ path, result }) =>
          result.kind === "read" ? [[path, result.image] as const] : [],
        ),
      )
      const failed = reads.flatMap(({ path, result }) =>
        result.kind === "failed" ? [{ path, cause: result.cause }] : [],
      )
      if (images.size === 0) {
        return { sizes: [], unshelved: failed }
      }
      shelved.delete(toolUseId)
      shelved.set(toolUseId, images)
      let total = sumBy([...shelved.values()], shelfBytes)
      for (const [id, older] of shelved) {
        if (total <= MAX_SHELVED_REPORT_IMAGE_BYTES || id === toolUseId) {
          break
        }
        shelved.delete(id)
        total -= shelfBytes(older)
      }
      const sizes = [...images].flatMap(([path, image]) => {
        const size = imageSizeOf(image.mediaType, image.content)
        return size.kind === "measured" ? [{ path, width: size.width, height: size.height }] : []
      })
      const measured = new Set(sizes.map((size) => size.path))
      const unmeasured = [...images.keys()]
        .filter((path) => !measured.has(path))
        .map((path) => ({ path, cause: "unreadable" as const }))
      return { sizes, unshelved: [...failed, ...unmeasured] }
    },
    find: (toolUseId, path) => shelved.get(toolUseId)?.get(path),
    release: (toolUseIds) => {
      for (const id of toolUseIds) {
        shelved.delete(id)
      }
    },
  }
}

/** レポートの `image` の塊・見比べの部品の画像の側・選択肢の比較の案の画像が指すパス（空のパスは除く）。 */
export function reportImagePaths(leaves: readonly ReportOutlineLeaf[]): readonly string[] {
  return leaves.flatMap(leafImagePaths).filter((path) => path !== "")
}

/**
 * 状態が `before` から `after` へ変わったときに、記録にも答え待ちにも無くなったレポートと質問の id。
 * 「前にあって後に無い」で取るのは、格納先に置いてからイベントが畳まれるまでの間に別のイベントが畳まれても、置いたばかりの画像を捨てないため。
 * 答えた質問は記録が先に登録されてから答え待ちを抜けるので、答えたあとも捨てない。
 */
export function releasedImageToolUseIds(
  before: Pick<SessionState, "records" | "pending">,
  after: Pick<SessionState, "records" | "pending">,
): readonly string[] {
  const remaining = new Set(imageToolUseIds(after))
  return imageToolUseIds(before).filter((id) => !remaining.has(id))
}

function leafImagePaths(leaf: ReportOutlineLeaf): readonly string[] {
  switch (leaf.component) {
    case "Picture":
      return [leaf.path]
    case "OptionCompare":
      return leaf.options.map((option) => option.picture)
    case "Shots":
      return leaf.items.map((item) => item.path)
    default:
      return comparisonSidesOf(leaf).flatMap((side) => (side.kind === "image" ? [side.path] : []))
  }
}

function shelfBytes(images: ReadonlyMap<string, ReportImage>): number {
  return sumBy([...images.values()], (image) => image.content.byteLength)
}

function imageToolUseIds(state: Pick<SessionState, "records" | "pending">): readonly string[] {
  return [
    ...state.records.flatMap((record) =>
      record.kind === "report" || record.kind === "question" ? [record.toolUseId] : [],
    ),
    ...state.pending.flatMap((ask) => (ask.kind === "question" ? [ask.id] : [])),
  ]
}
