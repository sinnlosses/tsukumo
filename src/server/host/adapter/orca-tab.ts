// `orca tab list` / `orca tab create` の `--json` 出力から、タブの形だけを取り出す。

import { isPlainObject } from "remeda"

import type { ViewPresence } from "../core/host.ts"

/** `orca tab list` に出てくるタブ1つ分。 */
export type OrcaTab = {
  readonly pageId: string
  readonly url: string
  readonly title: string
}

/** `orca tab list --json` の戻り値から、必要な3つのフィールドが揃ったタブだけを採る。 */
export function parseOrcaTabList(value: unknown): readonly OrcaTab[] {
  return (tabsOf(value) ?? []).flatMap((tab) => {
    if (
      isPlainObject(tab) &&
      typeof tab.browserPageId === "string" &&
      typeof tab.url === "string" &&
      typeof tab.title === "string"
    ) {
      return [{ pageId: tab.browserPageId, url: tab.url, title: tab.title }]
    }
    return []
  })
}

/**
 * `orca tab list --json` に `pageId` のタブがあるかを、`browserPageId` だけで見る。
 * `url` や `title` を欠いたタブも有るに数える（止められたページを無いと見誤らない）。
 * `result.tabs` の配列が無ければ、一覧として読めないので `failed`。
 */
export function parseOrcaTabPresence(value: unknown, pageId: string): ViewPresence {
  const tabs = tabsOf(value)
  if (tabs === undefined) {
    return { kind: "failed", reason: "タブ一覧を読めない" }
  }
  return tabs.some((tab) => isPlainObject(tab) && tab.browserPageId === pageId)
    ? { kind: "shown" }
    : { kind: "gone" }
}

/** `orca tab create --json` の戻り値から、作ったタブのページIDを取り出す。 */
export function parseOrcaCreatedPageId(value: unknown): string | undefined {
  if (!isPlainObject(value) || !isPlainObject(value.result)) {
    return undefined
  }
  const pageId = value.result.browserPageId
  return typeof pageId === "string" ? pageId : undefined
}

/** `result.tabs` の配列を取り出す。無ければ undefined。 */
function tabsOf(value: unknown): readonly unknown[] | undefined {
  if (!isPlainObject(value) || !isPlainObject(value.result) || !Array.isArray(value.result.tabs)) {
    return undefined
  }
  const tabs: readonly unknown[] = value.result.tabs
  return tabs
}
