// セッションの印（SDK の `tagSession`）の組み立てと読み取り。
// 外の世界（claude の transcript）に書かれる値なので、組み立てと読み取りを1箇所に集める。

import type { SessionSlot } from "../../../../shared/session/session-slot.ts"
import { MAX_PORT_NUMBER } from "../../../core/view-port.ts"

/** セッションの印の前置き。組み立ては {@link sessionTag} だけ（文字列を他所で作らない）。 */
const SESSION_TAG_PREFIX = "tsukumo"
/** 雑談のセッションの印に足す後置き。仕事のときは足さない（{@link sessionTag}）。 */
const SESSION_TAG_CHAT_SUFFIX = "chat"
/**
 * 目印の区切り。`:` を使わないのは、後置きの `chat` と読み違えないため。
 * `tsukumo:<パック>:chat@2` の最後の `@` から後ろが目印だと、区切りだけで分かる。
 */
const SESSION_MARK_SEPARATOR = "@"
/** 目印として読める形。レジストリの番号と、古い印のポート番号（`@0`〜`@65535`）の両方を通す。 */
const SESSION_MARK_NUMBER = /^[0-9]{1,5}$/
/** 目印の無い印の読み替え先。 */
const UNMARKED_NUMBER = 1

/**
 * キャラクターパック1つぶんの、そのモードのセッションの印（SDK の `tagSession`）。
 * 切り替え先のセッションを選ぶ鍵は、目印を除いた部分（パックとモード）。目印では絞らない。
 *
 * 印にパックの名前を混ぜるのは、キャラクターごとに別のセッションを持つため。
 * 印の無いセッション（同じディレクトリで使った素の `claude`）も、別のパックのセッションも、これで外れる。
 *
 * 雑談のときだけ `:chat` を足すのは、雑談と仕事で claude 側の文脈ごと分けるため。
 *
 * 末尾の目印（`@1` / `@2` …）は、セッションレジストリの番号。
 *
 * 印は会話の内容ではないので、claude 自身の transcript に付けても `docs/coding-standards.md`「会話内容の扱い」には触れない。
 */
export function sessionTag(characterName: string, chat: boolean, slot: SessionSlot): string {
  return `${sessionTagFamily(characterName, chat)}${SESSION_MARK_SEPARATOR}${String(slot)}`
}

/** 印を読み解いた姿（{@link readSessionMark}）。 */
export type SessionMark = {
  /** 目印。レジストリの番号か、古い印のポート番号。目印の無い印は 1。 */
  readonly markNumber: number
  /**
   * 目印まで揃えた印。
   * `tsukumo:<パック>` と `tsukumo:<パック>@1` は同じ印になる。
   */
  readonly tag: string
  /**
   * 目印を除いた印（`tsukumo:<パック>` / `tsukumo:<パック>:chat`）。
   * 切り替え先の一覧をパックとモードで絞るときに、これ同士を比べる。
   */
  readonly family: string
}

/**
 * transcript に付いていた印を読み解く。
 * tsukumo の印でなければ undefined（同じディレクトリで使った素の `claude` のセッションはここで落ちる）。
 *
 * 目印は必ず番号にし、印も `@<番号>` の形へ揃えてから返す:
 *
 * - `@2` や古い印の `@7328` のような数字 → その数
 * - それ以外（目印が無い・名前に `@` を含むパックの尻尾）→ {@link UNMARKED_NUMBER}
 */
export function readSessionMark(tag: string): SessionMark | undefined {
  if (!tag.startsWith(`${SESSION_TAG_PREFIX}:`)) {
    return undefined
  }

  const separator = tag.lastIndexOf(SESSION_MARK_SEPARATOR)
  const marked = separator === -1 ? undefined : markedNumber(tag.slice(separator + 1))
  const family = marked === undefined ? tag : tag.slice(0, separator)
  const markNumber = marked ?? UNMARKED_NUMBER
  return { markNumber, tag: `${family}${SESSION_MARK_SEPARATOR}${String(markNumber)}`, family }
}

/** 目印を外した印（`tsukumo:<パック>` / `tsukumo:<パック>:chat`）。{@link sessionTag} が目印を足すための下ごしらえ。 */
function sessionTagFamily(characterName: string, chat: boolean): string {
  const packTag = `${SESSION_TAG_PREFIX}:${characterName}`
  return chat ? `${packTag}:${SESSION_TAG_CHAT_SUFFIX}` : packTag
}

/** 印の末尾を目印として読む。目印として読めなければ undefined（パック名に `@` が入っているときの尻尾がここで落ちる）。 */
function markedNumber(mark: string): number | undefined {
  if (!SESSION_MARK_NUMBER.test(mark)) {
    return undefined
  }
  const marked = Number(mark)
  return marked <= MAX_PORT_NUMBER ? marked : undefined
}
