// `cmux --json tree` / `identify` / `new-surface` の出力から、タブの形だけを取り出す。

import { isPlainObject } from "remeda"

import type { ViewPresence } from "../core/host.ts"

/** `cmux --json tree` に出てくるブラウザのタブ1つ分。 */
export type CmuxBrowserSurface = {
  readonly ref: string
  readonly url: string
}

/** ブラウザのタブ1つと、それを持つワークスペースの `ref`。 */
export type CmuxWorkspaceBrowserSurface = CmuxBrowserSurface & {
  readonly workspaceRef: string
}

/** `tree` の surface のうち、`ref` と `url` が文字列のブラウザのタブだけを採る。 */
export function parseCmuxBrowserSurfaces(value: unknown): readonly CmuxBrowserSurface[] {
  return surfacesOf(value).flatMap((surface) => browserSurfaceOf(surface))
}

/**
 * `tree` の全部のワークスペースから、ブラウザのタブをワークスペースの `ref` つきで採る。
 * `ref` が文字列でないワークスペースの枝は捨てる。
 */
export function parseCmuxWorkspaceBrowserSurfaces(
  value: unknown,
): readonly CmuxWorkspaceBrowserSurface[] {
  return workspacesOf(value).flatMap((workspace) => {
    if (!isPlainObject(workspace) || typeof workspace.ref !== "string") {
      return []
    }
    const workspaceRef = workspace.ref
    return surfacesInWorkspace(workspace).flatMap((surface) =>
      browserSurfaceOf(surface).map((browser) => ({ ...browser, workspaceRef })),
    )
  })
}

/**
 * `tree` に `ref` の surface があるかを、`ref` だけで見る。
 * `url` や `type` を欠いた surface も有るに数える（止められたページを無いと見誤らない）。
 * `windows` の配列が無ければ、一覧として読めないので `failed`。
 */
export function parseCmuxSurfacePresence(value: unknown, ref: string): ViewPresence {
  if (!isPlainObject(value) || !Array.isArray(value.windows)) {
    return { kind: "failed", reason: "タブ一覧を読めない" }
  }
  return surfacesOf(value).some((surface) => isPlainObject(surface) && surface.ref === ref)
    ? { kind: "shown" }
    : { kind: "gone" }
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

/** surface 1つが `ref` と `url` の文字列を持つブラウザのタブなら、その1つだけの配列。 */
function browserSurfaceOf(surface: unknown): readonly CmuxBrowserSurface[] {
  if (
    isPlainObject(surface) &&
    surface.type === "browser" &&
    typeof surface.ref === "string" &&
    typeof surface.url === "string"
  ) {
    return [{ ref: surface.ref, url: surface.url }]
  }
  return []
}

/** `tree` の `windows[].workspaces[].panes[].surfaces[]` を辿る。途中が欠けた枝は捨てる。 */
function surfacesOf(value: unknown): readonly unknown[] {
  return workspacesOf(value).flatMap((workspace) => surfacesInWorkspace(workspace))
}

function workspacesOf(value: unknown): readonly unknown[] {
  return childrenOf(value, "windows").flatMap((window) => childrenOf(window, "workspaces"))
}

function surfacesInWorkspace(workspace: unknown): readonly unknown[] {
  return childrenOf(workspace, "panes").flatMap((pane) => childrenOf(pane, "surfaces"))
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
