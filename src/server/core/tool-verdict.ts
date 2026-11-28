// `PreToolUse` で、ツールの呼び出しを通す・拒む・入力を差し替えて通すの判定の結果。
// Claude Code のフックの出力の形はこの型の外（adapter）で組む。
// `rewrite` の `allow` は、差し替えた入力に許可を添える印。欄が無い `rewrite` は許可を添えない。

export type ToolVerdict =
  | { readonly kind: "allow" }
  | { readonly kind: "deny"; readonly reason: string }
  | {
      readonly kind: "rewrite"
      readonly input: Readonly<Record<string, unknown>>
      readonly allow?: true
    }
