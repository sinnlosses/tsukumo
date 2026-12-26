// 常駐のサーバの所在と、錠前と所在から読んだサーバの有無。

/** 錠前の持ち主が公開する、常駐のサーバの所在。 */
export type ServerLocation = {
  readonly pid: number
  readonly port: number
  /** 起動トークン入りの URL。 */
  readonly url: string
  /** 起動した版のコミット。読めなければ無い。 */
  readonly commit?: string
}

/**
 * `absent` は錠前を握る者がいない。
 * `unsettled` は握られているが頼める所在が無い（起動の途中か終了の途中）。
 */
export type ServerStanding =
  | { readonly kind: "absent" }
  | { readonly kind: "unsettled" }
  | { readonly kind: "running"; readonly location: ServerLocation }
