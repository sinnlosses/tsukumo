// 依頼に添えた画像の原寸の格納先。
// 送った原寸を直近の数枚だけプロセスのメモリに持ち、コピーを押したブラウザへ `/prompt-image/<id>` で配れるようにする。
//
// 記録（`SessionState`）と `hello` には原寸を載せない。
// 載るのはコピーと id の組（`RecordedPromptImage`）だけで、原寸はここにしか無い。
// 原寸は会話の内容なので、棚はディスクに書かない。
// 雑談の依頼の原寸だけは、会話のアーカイブがこの格納先から引いて別に書く（`docs/coding-standards.md`「会話内容の扱い」の例外の表）。
//
// 捨てる契機は2つ:
//   - 記録の集計期間（`MAX_SESSION_STATE_TURNS`）から依頼が落ちたとき（`releasedPromptImageIds`）
//   - 持っている原寸の合計の大きさが `MAX_SHELVED_PROMPT_IMAGE_BYTES` を超えたとき（古いほうから）

import { sumBy } from "remeda"

import type {
  PromptImage,
  RecordedPromptImage,
} from "../../../shared/session-driver/prompt-image.ts"
import type { SessionRecord } from "../../../shared/session/session-record.ts"

/**
 * 格納先に置く原寸の合計の大きさ（data URL の文字列の長さの合計）の上限。
 * 枚数で切ると1枚の上限（`MAX_PROMPT_IMAGE_BYTES`）を基準にした最悪値で決めるしかなく、実際のスクリーンショット（1枚 0.5 MiB 前後）では天井のごく一部しか使わないまま原寸が落ちる。
 * 大きさで切れば、小さい画像ほど多く残る。
 */
const MAX_SHELVED_PROMPT_IMAGE_BYTES = 128 * 1024 * 1024

/** 格納先に置いた1枚。原寸とコピーの対に、棚が振った id を添えたもの（駆動へはこの形で渡す）。 */
export type ShelvedPromptImage = PromptImage & { readonly id: string }

export type PromptImageShelf = {
  /**
   * 原寸を格納先に置き、1枚ごとに id を振って返す（並びは受け取った順のまま）。
   * 合計の大きさが上限を超えるあいだ、いま置いた画像を除いて古いほうから捨てる。
   */
  readonly shelve: (images: readonly PromptImage[]) => readonly ShelvedPromptImage[]
  /**
   * 続きからの復元で transcript から読み戻した原寸（data URL）を格納先に置き、記録に載せる形で返す（コピーはブラウザが作り直す）。
   * 上限の扱いは {@link PromptImageShelf.shelve} と同じ。
   */
  readonly shelveRestored: (fulls: readonly string[]) => readonly RecordedPromptImage[]
  /** id が指す原寸の data URL。棚に無ければ undefined（配る側が 404 にする）。 */
  readonly find: (id: string) => string | undefined
  /** id の原寸を捨てる（棚に無い id は黙って無視する）。 */
  readonly release: (ids: readonly string[]) => void
}

export function createPromptImageShelf(newId: () => string): PromptImageShelf {
  // `Map` は入れた順を保つので、先頭がいちばん古い。
  const shelved = new Map<string, string>()

  // 古いほうから捨てる対象は、いま置く前から棚にあった id だけ（挿入順で先頭側）。
  const place = (entries: readonly { readonly id: string; readonly full: string }[]): void => {
    const previousIds = [...shelved.keys()]
    for (const entry of entries) {
      shelved.set(entry.id, entry.full)
    }
    let total = sumBy([...shelved.values()], (full) => full.length)
    for (const id of previousIds) {
      if (total <= MAX_SHELVED_PROMPT_IMAGE_BYTES) {
        break
      }
      const full = shelved.get(id)
      if (full === undefined) {
        continue
      }
      shelved.delete(id)
      total -= full.length
    }
  }

  return {
    shelve: (images) => {
      const entries = images.map((image) => ({ ...image, id: newId() }))
      place(entries)
      return entries
    },
    shelveRestored: (fulls) => {
      const entries = fulls.map((full) => ({ full, id: newId() }))
      place(entries)
      return entries.map(({ id }) => ({ kind: "restored", id }))
    },
    find: (id) => shelved.get(id),
    release: (ids) => {
      for (const id of ids) {
        shelved.delete(id)
      }
    },
  }
}

/**
 * 格納先に置いた画像を、記録（`request` のイベント）に載せる形へ落とす。原寸をここで外す。
 * 駆動（本物も疑似も）はこれを通してから `request` を流すこと。原寸が記録へ紛れ込む口を1つに決めるため。
 */
export function recordedPromptImages(
  images: readonly ShelvedPromptImage[],
): readonly RecordedPromptImage[] {
  return images.map((image) => ({ kind: "sent", id: image.id, thumbnail: image.thumbnail }))
}

/**
 * 記録が `before` から `after` へ変わったときに、記録から消えた依頼の画像の id。
 * 集計期間から古い依頼が落ちたとき・起こし直して記録が空に戻ったときに、その原寸を格納先から捨てるのに使う。
 *
 * 「後の記録に無い id」ではなく「前にあって後に無い id」を返す。
 * 格納先に置いてから `request` のイベントが畳まれるまでの間は、その id がまだどちらの記録にも無い。
 * その間に別のイベントが畳まれても、置いたばかりの原寸を捨てないため。
 */
export function releasedPromptImageIds(
  before: readonly SessionRecord[],
  after: readonly SessionRecord[],
): readonly string[] {
  const remaining = new Set(recordedPromptImageIds(after))
  return recordedPromptImageIds(before).filter((id) => !remaining.has(id))
}

export function recordedPromptImageIds(records: readonly SessionRecord[]): readonly string[] {
  return records.flatMap((record) =>
    record.kind === "request" || record.kind === "aside"
      ? record.images.map((image) => image.id)
      : [],
  )
}
