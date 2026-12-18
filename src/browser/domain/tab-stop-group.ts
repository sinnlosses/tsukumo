// 止まり場所の群で、Tab で止まる口と矢印の移り先を導く。

export type TabStopGroupKeys = {
  /** 群の口の DOM の id を見た目の順に。隠れた口は入れない。 */
  readonly keys: readonly string[]
  /** 開いている行・押している見せ方。 */
  readonly chosen?: string
  /** 群の中にフォーカスがあるあいだだけ、その口。 */
  readonly focused?: string
}

/** Tab で止まる口。keys にある focused → keys にある chosen → 先頭の順。keys が空なら無い。 */
export function tabStopKeyOf(group: TabStopGroupKeys): string | undefined {
  return [group.focused, group.chosen, group.keys[0]].find(
    (key) => key !== undefined && group.keys.includes(key),
  )
}

/** `keys` の上で `from` の隣（`delta` の向き）。端と、`from` が `keys` に無いときは無い。 */
export function neighborKeyOf(
  keys: readonly string[],
  from: string,
  delta: 1 | -1,
): string | undefined {
  const index = keys.indexOf(from)
  return index === -1 ? undefined : keys[index + delta]
}
