// 利用者が「読みにくい語」として登録する綴りの検査済みの型と、それを作る唯一の判定。
// サーバの保存と照合、画面のボタンの表示が同じ判定を読む。

/** 1語の字数の上限。文を保存させないための制限で、`Array.from` で数える（絵文字1字は1字）。 */
const USER_PLAIN_WORD_MAX_CHARS = 20

/** 保存できる語の数の上限。 */
export const USER_PLAIN_WORD_CAPACITY = 200

/** 登録できると検査した綴り。作れるのは {@link isUserPlainWordSpelling} だけ。 */
export type UserPlainWordSpelling = string & { readonly __brand: "UserPlainWordSpelling" }

/** 上限以下で、空白と改行を含まず、文字か数字を1字以上含み、1字なら漢字か。前後の空白は落とさない（落とすのは呼ぶ側）。 */
export function isUserPlainWordSpelling(text: string): text is UserPlainWordSpelling {
  const chars = Array.from(text).length
  return (
    chars <= USER_PLAIN_WORD_MAX_CHARS &&
    !/\s/u.test(text) &&
    /[\p{L}\p{N}]/u.test(text) &&
    (chars >= 2 || /^\p{Script=Han}$/u.test(text))
  )
}
