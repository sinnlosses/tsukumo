// 帯の左端の部屋の名前と、いまのセッションの短縮IDの札。横に並べたサイドバーの行が名乗るあいだは、短縮IDだけになる。
// 「浅葱の間 - FA」のうち短縮IDだけがボタンで、押すと切り替え画面が開く（プルダウンにはしない）。
// ボタンへのホバーかフォーカスで、いまのセッションの一行（ID・始まった時刻・依頼の数・「押して切り替え」）を下に出す。
//
// 帯から札を落とすほど狭い画面では、同じ部品がキャラクターの選択メニューの頭の1行にも出る。
// その1行では主の字を部屋の名前にし、区切りの「-」を置かずに短縮IDを並べる。

import clsx from "clsx"
import { useState, type ReactElement } from "react"

import { useSessionDigest } from "../../../../features/session-switcher/use-session-digest.ts"
import { focusPressedOpener } from "../../../../utils/focus-return.ts"
import { Text } from "../../../ui/text/text.tsx"
import { Tooltip } from "../../../ui/tooltip/tooltip.tsx"
import { SESSION_TAG_DOM_ID } from "../domain/session-tag-dom-id.ts"
import type {
  ScreenNavSessionIdentity,
  ScreenNavSessionTag,
  ScreenNavSessionTitle,
} from "../hooks/use-session-switcher.ts"
import styles from "./screen-nav-session-tag.module.css"

/** 札を置く場所。帯の左端か、キャラクターの選択メニューの頭の1行か。 */
type ScreenNavSessionTagPlacement = "screen-nav" | "character-picker"

type ScreenNavSessionTagProps = {
  readonly tag: ScreenNavSessionTag
  readonly placement: ScreenNavSessionTagPlacement
}

const SWITCH_HINT = "押して切り替え"
const UNKNOWN_SESSION = "記録前のセッション"
/** ID が分かる前に短縮IDの場所へ出す字。 */
const NEW_SESSION_LABEL = "新規"

export function ScreenNavSessionTag(props: ScreenNavSessionTagProps): ReactElement {
  const { tag } = props
  const [peeking, setPeeking] = useState(false)

  return (
    <span
      className={clsx(
        styles["screen-nav-session-tag"],
        props.placement === "character-picker" && styles["is-picker"],
      )}
    >
      {props.placement === "screen-nav" && tag.title.kind !== "named-by-row" && (
        <>
          <SessionTagTitle title={tag.title} />
          <span className={styles["screen-nav-session-tag-dash"]} aria-hidden="true">
            -
          </span>
        </>
      )}
      {props.placement === "character-picker" && (
        <span className={styles["screen-nav-session-tag-picker-room"]}>{tag.title.room}</span>
      )}
      <Tooltip
        content={<SessionTagTooltip identity={tag.identity} active={peeking} />}
        placement="below"
        isEnabled={!tag.open}
        onOpenChange={setPeeking}
      >
        <button
          type="button"
          id={props.placement === "screen-nav" ? SESSION_TAG_DOM_ID : undefined}
          className={styles["screen-nav-session-tag-button"]}
          aria-haspopup="dialog"
          aria-expanded={tag.open}
          aria-label={accessibleName(tag.identity)}
          onClick={(event) => {
            focusPressedOpener(event.currentTarget)
            tag.onOpen()
          }}
        >
          <span className={styles["screen-nav-session-tag-id"]}>
            {tag.identity.kind === "known" ? tag.identity.shortId : NEW_SESSION_LABEL}
          </span>
        </button>
      </Tooltip>
    </span>
  )
}

type SessionTagTitleProps = {
  readonly title: Exclude<ScreenNavSessionTitle, { readonly kind: "named-by-row" }>
}

function SessionTagTitle(props: SessionTagTitleProps): ReactElement {
  const { title } = props
  if (title.kind === "room-only") {
    return (
      <Text
        element="span"
        size="subheading"
        tone="ink"
        weight="bold"
        className={styles["screen-nav-room"]}
      >
        {title.room}
      </Text>
    )
  }
  return (
    <span className={styles["screen-nav-title"]} title={`${title.project} · ${title.room}`}>
      <Text
        element="span"
        size="heading"
        tone="ink"
        weight="bold"
        className={styles["screen-nav-project"]}
      >
        {title.project}
      </Text>
      <Text
        element="span"
        size="secondary"
        tone="ink-quiet"
        weight="normal"
        className={styles["screen-nav-room-note"]}
      >
        {title.room}
      </Text>
    </span>
  )
}

type SessionTagTooltipProps = {
  readonly identity: ScreenNavSessionIdentity
  /** 出ているあいだだけ依頼の数を取りに行く。 */
  readonly active: boolean
}

function SessionTagTooltip(props: SessionTagTooltipProps): ReactElement {
  if (props.active && props.identity.kind === "known") {
    return <SessionTagTooltipWithDigest identity={props.identity} />
  }
  return <SessionTagLine identity={props.identity} />
}

function SessionTagTooltipWithDigest(props: {
  readonly identity: ScreenNavSessionIdentity & { readonly kind: "known" }
}): ReactElement {
  const digest = useSessionDigest({ kind: "session", sessionId: props.identity.sessionId })
  return digest.kind === "known" ? (
    <SessionTagLine identity={props.identity} requestCount={digest.requestCount} />
  ) : (
    <SessionTagLine identity={props.identity} />
  )
}

type SessionTagLineProps = {
  readonly identity: ScreenNavSessionIdentity
  readonly requestCount?: number
}

function SessionTagLine(props: SessionTagLineProps): ReactElement {
  const { identity } = props
  const parts =
    identity.kind === "known"
      ? [
          `セッション ${identity.shortId}`,
          identity.startedLabel,
          props.requestCount === undefined ? "" : `依頼 ${String(props.requestCount)}`,
        ]
      : [UNKNOWN_SESSION]
  return (
    <span className={styles["screen-nav-session-tag-tooltip"]}>
      {parts.filter((part) => part !== "").join(" · ")}
      <span className={styles["screen-nav-session-tag-hint"]}>{SWITCH_HINT}</span>
    </span>
  )
}

/** 読み上げの名前。部屋の名前は見える字で読めるので、名前には入れない。 */
function accessibleName(identity: ScreenNavSessionIdentity): string {
  const session = identity.kind === "known" ? `セッション ${identity.shortId}` : UNKNOWN_SESSION
  return `${session}。押すとセッションを切り替える画面を開く`
}
