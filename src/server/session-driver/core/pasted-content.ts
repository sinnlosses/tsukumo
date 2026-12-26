// 利用者が入力欄に貼り付けた文を claude へ送るときの包み（`<pasted_content>`）の決まり。
// 会話の内容を扱うので、ログにもファイルにも出さない。

/** 包みの1ブロック。前後の改行は包みが足したもので、文の端では欠けることがある。 */
const PASTED_BLOCK =
  /\n?<pasted_content id="([0-9a-f]{4})">\n([\s\S]*?)\n<\/pasted_content id="\1">\n?/g

const LEADING_BLANK_LINES = /^(?:[^\S\n]*\n)+/

/** 送る文の中の、包む1か所。 */
type Placement = {
  readonly start: number
  readonly body: string
}

/**
 * 改行を含む貼り付けを、送る文の貼った位置のまま包む。`newId` は4字の16進を返す。
 * 照合は先頭の空行と末尾の空白を落とした文で行い（送る文は末尾の空白が落ちている）、文に残っていない貼り付けは包まない。
 * 長い貼り付けから順に、ほかの包みと重ならない最初の位置を取るので、貼った順と文の中の並びは一致しなくてよい。
 */
export function pastedPromptText(
  text: string,
  pastes: readonly string[],
  newId: () => string,
): string {
  const placements = pastes
    .map((paste) => paste.replace(LEADING_BLANK_LINES, "").trimEnd())
    .filter((body) => body.includes("\n"))
    .toSorted((left, right) => right.length - left.length)
    .reduce<readonly Placement[]>((placed, body) => {
      const start = freeStart(text, body, placed, 0)
      return start === undefined ? placed : [...placed, { start, body }]
    }, [])
    .toSorted((left, right) => left.start - right.start)

  const wrapped = placements.reduce<{
    readonly out: string
    readonly end: number
    readonly ids: readonly string[]
  }>(
    ({ out, end, ids }, { start, body }) => {
      const id = freshId(body, ids, newId)
      return {
        out: `${out}${text.slice(end, start)}\n<pasted_content id="${id}">\n${body}\n${closingTag(id)}\n`,
        end: start + body.length,
        ids: [...ids, id],
      }
    },
    { out: "", end: 0, ids: [] },
  )
  return `${wrapped.out}${text.slice(wrapped.end)}`
}

/** 包みを外して、貼った文だけを元の位置に戻す。 */
export function withoutPastedContent(text: string): string {
  return text.replace(PASTED_BLOCK, "$2")
}

/** `from` 以降で、置き済みのどれとも重ならない `body` の最初の出現位置。 */
function freeStart(
  text: string,
  body: string,
  placed: readonly Placement[],
  from: number,
): number | undefined {
  const start = text.indexOf(body, from)
  if (start === -1) {
    return undefined
  }
  const overlapping = placed.find(
    (other) => start < other.start + other.body.length && other.start < start + body.length,
  )
  return overlapping === undefined
    ? start
    : freeStart(text, body, placed, overlapping.start + overlapping.body.length)
}

/** 同じ文でまだ使っておらず、本体の中の閉じタグとも紛れない id。 */
function freshId(body: string, used: readonly string[], newId: () => string): string {
  const id = newId()
  return used.includes(id) || body.includes(closingTag(id)) ? freshId(body, used, newId) : id
}

function closingTag(id: string): string {
  return `</pasted_content id="${id}">`
}
