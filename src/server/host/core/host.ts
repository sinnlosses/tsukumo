// ホスト（ターミナル環境）に依存する操作をまとめたポート。
//
// ここに書けるのは「ホストに何をしてほしいか」だけで、特定のホストの語彙を入れてはいけない（`docs/architecture/adr/0015-single-host-port.md`）。
//
// 失敗を例外にしない。ホストのコマンドが無い環境ではその操作を諦めて動作を続けるので、成否を戻り値で返す。
//
// 画面も入力もブラウザのページ側で完結するので、ホストに頼るのは「そのページをどこかに出す」「レポートに書かれたファイルをホストで開く」の2つに絞ってある。

/** ホストへの依頼の結果。失敗しても呼び出し側は続行できる。 */
export type HostResult =
  | { readonly kind: "ok" }
  | { readonly kind: "failed"; readonly reason: string }

export type Host = {
  /** URL のビューを開いて利用者に見せる。すでに開いているタブは探さない。 */
  readonly showView: (url: string) => Promise<HostResult>
  /**
   * ファイルを1つ、ホストで開く。`path` は `cwd` 相対か絶対パスで、`cwd` はそのファイルを開くセッションの作業先。
   * 相対パスを tsukumo 自身の `process.cwd()` から解かない。
   * 任意の文字列を通してよいかどうかは判断しないので、呼び出し側が git 管理下にあるかを確かめてから渡す（`openTrackedFile`）。
   * 行番号は渡さない（いまのホストに口が無い）。
   */
  readonly openFile: (file: { readonly path: string; readonly cwd: string }) => Promise<HostResult>
}
