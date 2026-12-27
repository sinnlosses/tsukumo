// 受付のドラフトの登録で決めること（どの `tw` で打つか・本文の形）。

/** 登録を打つ `tw`。打たないなら undefined。 */
export function registrationTwOf(options: {
  readonly fakeSession: boolean
  /** `TSUKUMO_TW` の値。 */
  readonly twCommand?: string
  readonly workflowTw: string
}): string | undefined {
  // 取り込みの本物の `tw` は公開の Issue を作成するので、疑似セッションでは差し替えがあるときだけ打つ。
  return options.fakeSession && options.twCommand === undefined ? undefined : options.workflowTw
}

/** ドラフトの本文。`## やること` は、別リポジトリ宛てのときだけ `### 作業先` を持つ。 */
export function draftBodyOf(purpose: string, workRepo?: string): string {
  const background = `## 目的・背景\n\n${purpose}\n`
  return workRepo === undefined
    ? background
    : `${background}\n## やること\n\n### 作業先\n\n- \`${workRepo}\`\n`
}
