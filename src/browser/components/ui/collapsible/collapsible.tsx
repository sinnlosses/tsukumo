// 見出しを押して開閉する箱を描く部品。中身は Astryx の `Collapsible`。
// 開く側の字は本文の段（`--font-body`）にそろえる。

import { Collapsible as AstryxCollapsible } from "@astryxdesign/core/Collapsible"
import { useState, type ReactElement, type ReactNode } from "react"

import styles from "./collapsible.module.css"

/** 開閉を部品に任せる形（defaultOpen）か、呼ぶ側が持つ形（isOpen と onOpenChange）か。 */
type CollapsibleOpenProps =
  | {
      /** 最初から開いているか。 */
      readonly defaultOpen: boolean
      readonly isOpen?: never
      readonly onOpenChange?: never
    }
  | {
      readonly defaultOpen?: never
      /** 開いているか。呼ぶ側が持つ。 */
      readonly isOpen: boolean
      /** 見出しを押して開閉が変わるときに呼ばれる。 */
      readonly onOpenChange: (open: boolean) => void
    }

export type CollapsibleProps = CollapsibleOpenProps & {
  readonly trigger: ReactNode
  /** 見出しと中の字の段。省くと本文の段（`--font-body`）、label は手順の行の段（`--font-label`）。 */
  readonly textSize?: "body" | "label"
  /** 開閉の印の位置と向き。省くと左の ›。`end-up` は右端で、閉じているあいだは上を向く（下端に固定して上へ伸びる箱）。 */
  readonly chevron?: "start" | "end-up"
  readonly children: ReactNode
}

export function Collapsible(props: CollapsibleProps): ReactElement {
  const [ownOpen, setOwnOpen] = useState(props.defaultOpen ?? false)
  const open = props.isOpen ?? ownOpen
  const setOpen = (next: boolean): void => {
    if (props.isOpen === undefined) {
      setOwnOpen(next)
    } else {
      props.onOpenChange?.(next)
    }
  }
  return (
    <AstryxCollapsible
      ref={(root) => attachUntilFound(root, open, setOpen)}
      className={styles["root"]}
      isOpen={open}
      onOpenChange={setOpen}
      trigger={
        <span className={styles["trigger"]} data-text-size={props.textSize}>
          {props.trigger}
        </span>
      }
      chevronPosition={props.chevron === "end-up" ? "end" : "start"}
      data-chevron={props.chevron}
    >
      <div className={styles["body"]} data-text-size={props.textSize}>
        {props.children}
      </div>
    </AstryxCollapsible>
  )
}

// 閉じた中身をページ内検索に当てる。React の `hidden` は真偽値しか受けず until-found を書けないので、属性と beforematch を ref で付け外しする。
function attachUntilFound(
  root: HTMLDivElement | null,
  open: boolean,
  setOpen: (open: boolean) => void,
): (() => void) | undefined {
  const content = root?.querySelector(":scope > .astryx-collapsible-content")
  if (content === null || content === undefined) {
    return undefined
  }
  const openOnMatch = (): void => {
    setOpen(true)
  }
  if (open) {
    content.removeAttribute("hidden")
  } else {
    content.setAttribute("hidden", "until-found")
    content.addEventListener("beforematch", openOnMatch)
  }
  return () => {
    content.removeEventListener("beforematch", openOnMatch)
  }
}
