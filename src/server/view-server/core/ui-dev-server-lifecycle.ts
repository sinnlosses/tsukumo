// `--dev` の開発サーバを、いつ起こしていつ下ろすか。
// 起こすのは、ブラウザ側の中身が起動時から変わり、サーバ側が起動時のままのときだけ。
// サーバ側が変わったら下ろし、プロセスを上げ直すまで起こし直さない（新しいブラウザ側が古いサーバと話すことになるため）。

import { sourceDrift, type SourceFingerprint } from "./source-drift.ts"

/** `Server` は起こした開発サーバの値（core からは中身を見ない）。 */
export type UiDevServerLifecycle<Server> =
  | { readonly kind: "dormant"; readonly heldNoticeShown: boolean }
  | { readonly kind: "starting" }
  | { readonly kind: "running"; readonly server: Server }
  | { readonly kind: "retired" }

export type SourcePair = {
  readonly browser: SourceFingerprint
  readonly server: SourceFingerprint
}

export type UiDevServerEvent<Server> =
  | {
      readonly kind: "browser-source-changed"
      readonly atStartup: SourcePair
      readonly now: SourcePair
    }
  | { readonly kind: "start-succeeded"; readonly server: Server }
  | { readonly kind: "start-failed"; readonly reason: string }
  | { readonly kind: "server-source-changed" }

export type UiDevServerEffect<Server> =
  | { readonly kind: "none" }
  | { readonly kind: "start" }
  | { readonly kind: "notice-held" }
  | { readonly kind: "reload" }
  | { readonly kind: "notice-start-failed"; readonly reason: string }
  | { readonly kind: "retire"; readonly server: Server }

export type UiDevServerStep<Server> = {
  readonly next: UiDevServerLifecycle<Server>
  readonly effect: UiDevServerEffect<Server>
}

export function stepUiDevServerLifecycle<Server>(
  state: UiDevServerLifecycle<Server>,
  event: UiDevServerEvent<Server>,
): UiDevServerStep<Server> {
  if (state.kind === "dormant" && event.kind === "browser-source-changed") {
    return wake(state.heldNoticeShown, event.atStartup, event.now)
  }
  if (state.kind === "starting" && event.kind === "start-succeeded") {
    return { next: { kind: "running", server: event.server }, effect: { kind: "reload" } }
  }
  if (state.kind === "starting" && event.kind === "start-failed") {
    return {
      next: { kind: "retired" },
      effect: { kind: "notice-start-failed", reason: event.reason },
    }
  }
  if (state.kind === "running" && event.kind === "server-source-changed") {
    return { next: { kind: "retired" }, effect: { kind: "retire", server: state.server } }
  }
  return { next: state, effect: { kind: "none" } }
}

// ブラウザ側の指紋が取れなければ変わったとみなし、サーバ側の指紋が取れなければ同じとみなす。
// どちらも、分からないことを理由に開発サーバを止めないため。
function wake<Server>(
  heldNoticeShown: boolean,
  atStartup: SourcePair,
  now: SourcePair,
): UiDevServerStep<Server> {
  const dormant = { kind: "dormant", heldNoticeShown } as const
  if (sourceDrift(atStartup.browser, now.browser, "changed") === "same") {
    return { next: dormant, effect: { kind: "none" } }
  }
  if (sourceDrift(atStartup.server, now.server, "same") === "same") {
    return { next: { kind: "starting" }, effect: { kind: "start" } }
  }
  return heldNoticeShown
    ? { next: dormant, effect: { kind: "none" } }
    : { next: { kind: "dormant", heldNoticeShown: true }, effect: { kind: "notice-held" } }
}
