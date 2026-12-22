// 一覧モードの器。箱（`<dialog>`・面・↑↓ を受ける枠）と頭の1行（題・件数・検索欄・置く側の口・閉じる）を持ち、頭の下の中身は置く側が渡す。
// 頭の下に置く絞り込みの帯（`BoardFilterBar`）もここに置く。
//
// `<dialog>` は top layer に出るので、置き場の `overflow` には切り取られない。
// 中身は開いている間だけ描く。
// 検索欄の `autoFocus` は描いた瞬間にしか効かないので、常に描いておくと開いたときにフォーカスが入らない。
//
// ↑↓ は枠（`tabIndex={-1}`）で受ける。
// 行や本文のような押せない所を押すとフォーカスは枠に移るので、そのあとも ↑↓ が効く。
// 確認の dialog は `outsideFrame` で枠の外に置く。枠の中に置くと、確認の中で打った ↑↓ が React の木を伝って一覧の選択を動かす。

import type { KeyboardEvent, ReactElement, ReactNode, RefObject } from "react"

import { Button } from "../button/button.tsx"
import { Dialog } from "../dialog/dialog.tsx"
import { CloseIcon, SearchIcon } from "../icon/icon.tsx"
import { SearchField } from "../search-field/search-field.tsx"
import { SegmentedControl } from "../segmented-control/segmented-control.tsx"
import { Surface } from "../surface/surface.tsx"
import styles from "./board-dialog.module.css"

/** 頭の検索欄。開いたときにフォーカスを受け、選んでいる行を `aria-activedescendant` で指す（行に DOM のフォーカスは移さない）。 */
type BoardSearch = {
  /** 読み上げの名前。画面には出さない。 */
  readonly label: string
  readonly placeholder: string
  readonly query: string
  readonly listId: string
  /** 選んでいる行の DOM の id。行が無ければ `undefined`。 */
  readonly activeOptionId?: string
  readonly onQueryChange: (query: string) => void
  readonly onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
}

type BoardDialogProps = {
  readonly open: boolean
  /** 頭の題と、`<dialog>` の読み上げの名前。 */
  readonly title: string
  /** 一覧が読めているときだけ、題に件数を添えて頭に検索欄を置く（読み込み中・読めない・0件では題と口だけ）。 */
  readonly listed:
    | { readonly kind: "none" }
    | { readonly kind: "some"; readonly total: number; readonly search: BoardSearch }
  /** 閉じる口の左に並べる口。 */
  readonly tools?: ReactNode
  readonly frameRef: RefObject<HTMLDivElement | null>
  readonly onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void
  readonly onClose: () => void
  /** 頭の下に積む中身。 */
  readonly children: ReactNode
  /** `<dialog>` の中・枠の外に置くもの。 */
  readonly outsideFrame?: ReactNode
}

type BoardFilterBarProps<T extends string> = {
  /** 読み上げの名前。画面には出さない。 */
  readonly label: string
  readonly value: T
  readonly items: readonly {
    readonly value: T
    readonly label: string
    readonly icon?: ReactNode
    readonly count?: number
  }[]
  readonly onChange: (value: T) => void
  /** 札の列の後ろに並べるもの。 */
  readonly children?: ReactNode
}

export function BoardDialog({ frameRef, ...props }: BoardDialogProps): ReactElement {
  const { listed } = props
  return (
    <Dialog
      open={props.open}
      ariaLabel={props.title}
      backdrop="dim"
      placement={{ kind: "auto" }}
      onClose={props.onClose}
      className={styles["board-dialog"]}
    >
      {props.open && (
        <Surface
          tone="surface"
          space="none"
          radius="xl"
          shadow="overlay"
          className={styles["board-surface"]}
        >
          <div
            ref={frameRef}
            className={styles["board-frame"]}
            tabIndex={-1}
            onKeyDown={props.onKeyDown}
          >
            <div className={styles["board-head"]}>
              <h2 className={styles["board-title"]}>
                {props.title}
                {listed.kind === "some" && (
                  <span className={styles["board-total"]}>{String(listed.total)}</span>
                )}
              </h2>
              <span className={styles["board-search-slot"]}>
                {listed.kind === "some" && <BoardSearchBox search={listed.search} />}
              </span>
              <span className={styles["board-tools"]}>
                {props.tools}
                <Button
                  variant="ghost"
                  size="action"
                  pressed="none"
                  disabled={false}
                  ariaLabel="閉じる"
                  disclosure={{ kind: "none" }}
                  className={styles["board-close"]}
                  onClick={props.onClose}
                >
                  <CloseIcon />
                </Button>
              </span>
            </div>
            {props.children}
          </div>
        </Surface>
      )}
      {props.outsideFrame}
    </Dialog>
  )
}

/** 頭の下の札の列。1行に収め、入りきらない狭い幅では横に転がす（折り返して頭の高さを変えない）。 */
export function BoardFilterBar<T extends string>(props: BoardFilterBarProps<T>): ReactElement {
  return (
    <div className={styles["board-filter-row"]}>
      <div className={styles["board-filter"]}>
        <SegmentedControl
          label={props.label}
          value={props.value}
          items={props.items}
          fit="content"
          onChange={props.onChange}
        />
      </div>
      {props.children}
    </div>
  )
}

function BoardSearchBox({ search }: { readonly search: BoardSearch }): ReactElement {
  return (
    <label className={styles["board-search-label"]}>
      <Surface
        tone="ground"
        space="none"
        radius="md"
        shadow="none"
        className={styles["board-search"]}
      >
        <SearchIcon />
        <SearchField
          label={search.label}
          placeholder={search.placeholder}
          value={search.query}
          listId={search.listId}
          activeOptionId={search.activeOptionId}
          className={styles["board-search-input"]}
          hasAutoFocus
          onChange={search.onQueryChange}
          onKeyDown={search.onKeyDown}
        />
      </Surface>
    </label>
  )
}
