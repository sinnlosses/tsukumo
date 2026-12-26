// 読み手が後続の課題で付くまでの、期限つきの例外の表。読み手が付いた行は外す。

type PendingReaderBase = {
  readonly file: string
  readonly reason: string
  readonly removeWhen: string
}

export type PendingReader = PendingReaderBase &
  (
    | { readonly missingReader: "browser" }
    | { readonly missingReader: "server" }
    | { readonly missingReader: "production"; readonly exportName: string }
  )

export const PENDING_READERS: readonly PendingReader[] = [
  {
    file: "src/shared/session/work-strip-overview.ts",
    missingReader: "server",
    reason: "進み具合のプログレスバーの概況の導出に使い、server に読み手がまだ無い",
    removeWhen: "server が全セッションの概況を組んでページへ流す（ADR 0174「後段の切り方」の順 4）",
  },
  {
    file: "src/shared/session/phase-duration.ts",
    missingReader: "server",
    reason: "進み具合のプログレスバーの概況の導出に使い、server に読み手がまだ無い",
    removeWhen: "server が全セッションの概況を組んでページへ流す（ADR 0174「後段の切り方」の順 4）",
  },
  {
    file: "src/shared/session/remaining-estimate.ts",
    missingReader: "server",
    reason: "進み具合のプログレスバーの概況の導出に使い、server に読み手がまだ無い",
    removeWhen: "server が全セッションの概況を組んでページへ流す（ADR 0174「後段の切り方」の順 4）",
  },
  {
    file: "src/shared/session/turn-elapsed.ts",
    missingReader: "server",
    reason: "進み具合のプログレスバーの概況の導出に使い、server に読み手がまだ無い",
    removeWhen: "server が全セッションの概況を組んでページへ流す（ADR 0174「後段の切り方」の順 4）",
  },
  {
    file: "src/shared/item/item-asset.ts",
    missingReader: "browser",
    reason:
      "アイテムの素材の URL の作り方・読み方は server の3か所だけが読み、browser に読み手がまだ無い",
    removeWhen:
      "browser がアイテムの素材の URL を組む・読む場面を持つ、または server 専用の配置先に戻す",
  },
  {
    file: "src/shared/session/work-segment.ts",
    missingReader: "server",
    reason: "進み具合のプログレスバーの概況の導出に使い、server に読み手がまだ無い",
    removeWhen: "server が全セッションの概況を組んでページへ流す（ADR 0174「後段の切り方」の順 4）",
  },
  {
    file: "src/shared/session/phase-mark.ts",
    missingReader: "server",
    reason: "進み具合のプログレスバーの概況の導出に使い、server に読み手がまだ無い",
    removeWhen: "server が全セッションの概況を組んでページへ流す（ADR 0174「後段の切り方」の順 4）",
  },
  {
    file: "src/shared/session/work-strip-mark.ts",
    missingReader: "server",
    reason: "進み具合のプログレスバーの概況の導出に使い、server に読み手がまだ無い",
    removeWhen: "server が全セッションの概況を組んでページへ流す（ADR 0174「後段の切り方」の順 4）",
  },
  {
    file: "src/shared/session/work-strip-status.ts",
    missingReader: "server",
    reason: "進み具合のプログレスバーの概況の導出に使い、server に読み手がまだ無い",
    removeWhen: "server が全セッションの概況を組んでページへ流す（ADR 0174「後段の切り方」の順 4）",
  },
  {
    file: "src/browser/components/ui/theme-root/tsukumo-theme.ts",
    missingReader: "production",
    exportName: "tsukumoTheme",
    reason:
      "読むのは `astryx theme build`（`theme:build` と lint の `--check`）で、`src/`・`scripts/` の import には現れない",
    removeWhen: "外部の道具が読む export を、この検査が読み手として数える",
  },
  {
    file: "scripts/document/glossary-status.ts",
    missingReader: "production",
    exportName: "appearsIn",
    reason:
      "確定の識別子の検査（test/architecture/glossary.test.ts）が、生成と同じ数え方を使うために読む",
    removeWhen:
      "生成が確定の識別子も検査する、またはこの検査が glossary-status の1つの口だけを読む",
  },
  {
    file: "scripts/document/glossary-status.ts",
    missingReader: "production",
    exportName: "wordsOfIdentifierText",
    reason:
      "確定の識別子の検査（test/architecture/glossary.test.ts）が、生成と同じ数え方を使うために読む",
    removeWhen:
      "生成が確定の識別子も検査する、またはこの検査が glossary-status の1つの口だけを読む",
  },
  {
    file: "scripts/document/glossary-status.ts",
    missingReader: "production",
    exportName: "continuationOf",
    reason:
      "確定の識別子の検査（test/architecture/glossary.test.ts）が、生成と同じ数え方を使うために読む",
    removeWhen:
      "生成が確定の識別子も検査する、またはこの検査が glossary-status の1つの口だけを読む",
  },
]

/** `"production"` の行から、`<パス>#<名前>` と理由の対応を作る。 */
export function pendingProductionExports(
  rows: readonly PendingReader[],
): Readonly<Record<string, string>> {
  return Object.fromEntries(
    rows.flatMap((row) =>
      row.missingReader === "production" ? [[`${row.file}#${row.exportName}`, row.reason]] : [],
    ),
  )
}

/** `"browser"` の行の `file` から `src/` を外した相対パスの集合を作る。 */
export function pendingBrowserReaderFiles(rows: readonly PendingReader[]): ReadonlySet<string> {
  return new Set(
    rows.flatMap((row) =>
      row.missingReader === "browser" ? [row.file.replace(/^src\//, "")] : [],
    ),
  )
}

/** `"server"` の行の `file` から `src/` を外した相対パスの集合を作る。 */
export function pendingServerReaderFiles(rows: readonly PendingReader[]): ReadonlySet<string> {
  return new Set(
    rows.flatMap((row) => (row.missingReader === "server" ? [row.file.replace(/^src\//, "")] : [])),
  )
}
