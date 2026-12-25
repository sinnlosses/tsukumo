// セッションを作るときに1回決まる値。そのセッションの組み立てだけが読む。

export type SessionWorkplace = {
  /** claude の作業先。起動先のパック（`characters/local`）と `TSUKUMO_CHARACTER` の相対パスもここから読む。 */
  readonly cwd: string
  /** claude の子プロセスと使い捨ての問い合わせへ引き継ぐ環境変数（`Config.inheritedEnv`）。 */
  readonly inheritedEnv: Readonly<Record<string, string | undefined>>
}
