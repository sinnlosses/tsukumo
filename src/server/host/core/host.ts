// ホスト（ターミナル環境）に依存する操作をまとめたポート。
//
// ここに書けるのは「ホストに何をしてほしいか」だけで、特定のホストの語彙を入れてはいけない（`docs/architecture/adr/0015-single-host-port.md`）。
//
// 失敗を例外にしない。ホストのコマンドが無い環境ではその操作を諦めて動作を続けるので、成否を戻り値で返す。
//
// 操作は「ビューを見せる」と「ファイルを開く」の2つと、持つホストだけが付ける任意の操作「タブの知らせ」（`noticeView`）と「ビューを前に出す」（`bringViewToFront`）。
// 見せたビューを閉じる手段と、まだ見えているかを問う手段と、そのビューを前に出す手段は「見せる」の結果に付く。
// 画面も入力もブラウザのページ側で完結するので、ホストに頼るのは「そのページをどこかに出す」「レポートに書かれたファイルをホストのエディタで開く」「隠れているタブに知らせる」「別の tsukumo が配るビューのタブへ移る」に絞ってある。

/** ホストへの依頼の結果。失敗しても呼び出し側は続行できる。 */
export type HostResult =
  | { readonly kind: "ok" }
  | { readonly kind: "failed"; readonly reason: string }

/** 見せたビューがまだホストにあるか。`failed` は問い合わせそのものが失敗し、有無が分からない。 */
export type ViewPresence =
  | { readonly kind: "shown" }
  | { readonly kind: "gone" }
  | { readonly kind: "failed"; readonly reason: string }

/**
 * ビューを見せた結果。見せられたときは、そのビューを閉じる手段と、まだ見えているかを問う手段と、
 * 見せたタブそのものを前に出す手段が付く。
 * 問えないホストは `checkShown` を、タブを名指せないホストは `bringToFront` を持たない。
 * `showView` の呼び直しはフォーカスを移さないので、ページを読み直さずに前に出すときは `bringToFront` を使う。
 */
export type ShowViewResult =
  | {
      readonly kind: "ok"
      readonly close: () => Promise<HostResult>
      readonly checkShown?: () => Promise<ViewPresence>
      readonly bringToFront?: () => Promise<HostResult>
    }
  | { readonly kind: "failed"; readonly reason: string }

/** タブの知らせ。`urgent` が真なら利用者の手を止めてでも見せる（OS のバナーを出す）。 */
export type ViewNotice =
  | {
      readonly kind: "raise"
      readonly title: string
      readonly subtitle: string
      readonly urgent: boolean
    }
  | { readonly kind: "clear" }

/** ビューを前に出した結果。`missing` はそのビューのタブがホストに無い（新しく開かない）。 */
export type BringViewToFrontResult =
  | { readonly kind: "ok" }
  | { readonly kind: "missing" }
  | { readonly kind: "failed"; readonly reason: string }

export type Host = {
  /**
   * URL のビューを見えている状態にする。まだ無ければ開き、既にあればその内容を最新にする。
   * 同じ URL で何度呼んでもビューは1つ。
   */
  readonly showView: (url: string) => Promise<ShowViewResult>
  /**
   * ファイルを1つ、ホストのエディタで開く。`path` は `cwd` 相対か絶対パスで、`cwd` はそのファイルを開くセッションの作業先。
   * 相対パスを tsukumo 自身の `process.cwd()` から解かない。
   * 任意の文字列を通してよいかどうかは判断しないので、呼び出し側が git 管理下にあるかを確かめてから渡す（`openTrackedFile`）。
   * 行番号は渡さない（いまのホストに口が無い）。
   */
  readonly openFile: (file: { readonly path: string; readonly cwd: string }) => Promise<HostResult>
  /** `url` のビューのタブにタブの知らせを上げる・外す。持たないホストには付けない。 */
  readonly noticeView?: (url: string, notice: ViewNotice) => Promise<HostResult>
  /**
   * `url` のビューを開いているタブを探して前に出す。持たないホストには付けない。
   * `cwd` はそのビューを配る tsukumo を起こしたディレクトリ。
   * 探す範囲は tsukumo を起こした場所に絞らず、タブが無ければ新しく開かない。
   */
  readonly bringViewToFront?: (view: {
    readonly url: string
    readonly cwd: string
  }) => Promise<BringViewToFrontResult>
}
