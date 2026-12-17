import type { Root } from "hast"

const REPORT_HAST_LIMIT = 200

export type HastCache = {
  /** 引いたものは最近使った側へ寄せる。 */
  readonly get: (text: string) => Root | undefined
  readonly set: (text: string, tree: Root) => void
}

/**
 * 覚える本文（鍵の Markdown）の字数の合計の上限。1件の本文は数千字が普通で、200件が平均 5000 字でも収まる 100万字を目安にした。
 * 木はおおよそ本文の字数に比例して膨らむので、長い塊が並んでも保持量が頭打ちになる。
 */
const REPORT_HAST_CHAR_LIMIT = 1_000_000

export const REPORT_HAST_CACHE = createHastCache(REPORT_HAST_LIMIT, REPORT_HAST_CHAR_LIMIT)

/**
 * Markdown の文字列から、描画の木（hast。サニタイズまで済んだもの）を引く LRU。件数と、鍵の字数の合計の両方に上限を持つ。
 * 会話の内容を持つのでメモリの中だけに置き、ディスクにもログにも出さない。
 */
function createHastCache(limit: number, charLimit: number): HastCache {
  const entries = new Map<string, Root>()
  let chars = 0
  return {
    get(text) {
      const tree = entries.get(text)
      if (tree !== undefined) {
        entries.delete(text)
        entries.set(text, tree)
      }
      return tree
    },
    set(text, tree) {
      if (entries.delete(text)) {
        chars -= text.length
      }
      entries.set(text, tree)
      chars += text.length
      // いま足したもの1件だけは、字数が上限を超えていても残す。
      while (entries.size > 1 && (entries.size > limit || chars > charLimit)) {
        const oldest = entries.keys().next()
        if (oldest.done === true) {
          break
        }
        entries.delete(oldest.value)
        chars -= oldest.value.length
      }
    },
  }
}
