// 端末の入口が、常駐のサーバの有無を1回読むたびに次に何をするかの判断。

import type { ServerLocation, ServerStanding } from "./server-standing.ts"

export type EntryStep =
  | { readonly kind: "start" }
  | { readonly kind: "wait" }
  | { readonly kind: "ask"; readonly location: ServerLocation }
  | { readonly kind: "fail"; readonly reason: EntryFailure }

/** `exited` は、起動したサーバが頼みを受ける前に終わった。`timeout` は、待つ上限を過ぎた。 */
export type EntryFailure = "exited" | "timeout"

/** この入口が起動したサーバのプロセス。`none` はまだ起動していない。 */
export type LaunchedProcess = "none" | "alive" | "exited"

/**
 * 錠前が握られているあいだは、起動したプロセスが終わっていても待つ。
 * 同時に打たれた別の入口のサーバに錠前を取られると、自分の起動した側が先に終わる。
 */
export function decideEntryStep(observed: {
  readonly standing: ServerStanding
  readonly launched: LaunchedProcess
  readonly timedOut: boolean
}): EntryStep {
  const { standing, launched, timedOut } = observed
  if (standing.kind === "running") {
    return { kind: "ask", location: standing.location }
  }
  if (timedOut) {
    return { kind: "fail", reason: "timeout" }
  }
  if (standing.kind === "unsettled") {
    return { kind: "wait" }
  }
  switch (launched) {
    case "none":
      return { kind: "start" }
    case "alive":
      return { kind: "wait" }
    case "exited":
      return { kind: "fail", reason: "exited" }
  }
}
