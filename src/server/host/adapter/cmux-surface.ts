// `cmux --json tree` / `identify` / `new-surface` の出力から、タブの形だけを取り出す。

import { isPlainObject } from "remeda"

/** `cmux --json tree` に出てくるブラウザのタブ1つ分。 */
export type CmuxBrowserSurface = {
  readonly ref: string
  readonly url: string
}

/** `tree` の `windows[].workspaces[].panes[].surfaces[]` を辿り、`ref` と `url` が文字列のブラウザのタブだけを採る。 */
export function parseCmuxBrowserSurfaces(value: unknown): readonly CmuxBrowserSurface[] {
  return childrenOf(value, "windows")
    .flatMap((window) => childrenOf(window, "workspaces"))
    .flatMap((workspace) => childrenOf(workspace, "panes"))
    .flatMap((pane) => childrenOf(pane, "surfaces"))
    .flatMap((surface) => {
      if (
        isPlainObject(surface) &&
        surface.type === "browser" &&
        typeof surface.ref === "string" &&
        typeof surface.url === "string"
      ) {
        return [{ ref: surface.ref, url: surface.url }]
      }
      return []
    })
}

/** `cmux --json identify` の `caller.pane_ref` を取り出す。読めなければ `paneRef` が無い。 */
export function parseCmuxCallerPane(value: unknown): { readonly paneRef?: string } {
  if (!isPlainObject(value) || !isPlainObject(value.caller)) {
    return {}
  }
  const paneRef = value.caller.pane_ref
  return typeof paneRef === "string" ? { paneRef } : {}
}

/** `cmux --json new-surface` の `surface_ref` を取り出す。読めなければ `ref` が無い。 */
export function parseCmuxCreatedSurface(value: unknown): { readonly ref?: string } {
  if (!isPlainObject(value)) {
    return {}
  }
  const surfaceRef = value.surface_ref
  return typeof surfaceRef === "string" ? { ref: surfaceRef } : {}
}

function childrenOf(value: unknown, key: string): readonly unknown[] {
  if (!isPlainObject(value)) {
    return []
  }
  const children: unknown = value[key]
  if (!Array.isArray(children)) {
    return []
  }
  const items: readonly unknown[] = children
  return items
}
