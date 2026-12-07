// 入力欄のマークダウンエディタの面を、初期読み込みの束から `import()` で外して読む口。
// 使い手はここの部品を使い、`MarkdownEditorSurface` を直接 import しない（直接 import するとエディタ一式が入口の束に戻る）。
// 読み始めるのはこの部品を描いたとき（面が `markdown` になったとき）。

import { useRef, type ComponentProps, type ReactElement, type RefObject } from "react"

import { useExternalSync } from "../../../../../hooks/use-external-sync.ts"
import { deferredModule } from "../../../../../stores/deferred-module.ts"
import styles from "./dispatch.module.css"
import type { ComposerSurface } from "./domain/composer-surface.ts"
import { TextAreaSurface } from "./text-area-surface.tsx"

const markdownEditorSurface = deferredModule(() => import("./markdown-editor-surface.tsx"))

type MarkdownSurfaceProps = Omit<ComponentProps<typeof TextAreaSurface>, "ref"> & {
  readonly ref: RefObject<ComposerSurface | null>
}

/**
 * 読み終わるまで（読めなかったときも）は、書式の行と同じ高さの空きを上に置いた素の `<textarea>` を出す。
 * 読み込み中の `<textarea>` にフォーカスがあれば、エディタに替わったあとへ引き継ぐ。
 */
export function MarkdownSurface({ ref, ...surface }: MarkdownSurfaceProps): ReactElement {
  const state = markdownEditorSurface.useLoadState()
  const pendingHadFocus = useRef(false)
  const ready = state.kind === "ready"
  useExternalSync(() => {
    if (ready && pendingHadFocus.current) {
      pendingHadFocus.current = false
      ref.current?.focus()
    }
  }, [ready, ref])
  if (state.kind === "ready") {
    return <state.module.MarkdownEditorSurface ref={ref} {...surface} />
  }
  return <PendingMarkdownSurface ref={ref} hadFocus={pendingHadFocus} {...surface} />
}

function PendingMarkdownSurface({
  hadFocus,
  ...surface
}: MarkdownSurfaceProps & { readonly hadFocus: RefObject<boolean> }): ReactElement {
  return (
    <div
      ref={(frame) => {
        if (frame === null) {
          return undefined
        }
        return () => {
          hadFocus.current = frame.contains(document.activeElement)
        }
      }}
      className={styles["dispatch-surface-pending"]}
    >
      <div aria-hidden="true" className={styles["dispatch-format-bar-space"]} />
      <TextAreaSurface {...surface} />
    </div>
  )
}
