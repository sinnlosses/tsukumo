// 書き換えの前後の文面から、変わった区間だけを取り出す。
// 区間だけを差し替えると、元に戻したときにキャレットとスクロールが動かない。

/** `before` の `from`〜`to` を `insert` に置き換えると `after` になる。 */
export type ChangedSpan = {
  readonly from: number
  readonly to: number
  readonly insert: string
}

/** 共通の頭と共通の尻を除いた区間。サロゲートペアの途中では切らない。 */
export function changedSpan(before: string, after: string): ChangedSpan {
  const head = commonHeadLength(before, after)
  const tail = commonTailLength(before, after, head)
  return {
    from: head,
    to: before.length - tail,
    insert: after.slice(head, after.length - tail),
  }
}

function commonHeadLength(before: string, after: string): number {
  const limit = Math.min(before.length, after.length)
  let length = 0
  while (length < limit && before[length] === after[length]) {
    length += 1
  }
  return length > 0 && isHighSurrogate(before.charCodeAt(length - 1)) ? length - 1 : length
}

function commonTailLength(before: string, after: string, head: number): number {
  const limit = Math.min(before.length, after.length) - head
  let length = 0
  while (
    length < limit &&
    before[before.length - 1 - length] === after[after.length - 1 - length]
  ) {
    length += 1
  }
  return length > 0 && isLowSurrogate(before.charCodeAt(before.length - length))
    ? length - 1
    : length
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff
}
