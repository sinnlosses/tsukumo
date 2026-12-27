// 見本帳の `ui/` の節のうち、配置（Stack・HStack）・アイコン・読み込み中（Skeleton・Spinner・TypingDots）・パンくずの部品。

import { useRef, type ReactElement, type ReactNode } from "react"

import { BreadcrumbTrail } from "../../ui/breadcrumb-trail/breadcrumb-trail.tsx"
import { HStack } from "../../ui/h-stack/h-stack.tsx"
import {
  AchievementIcon,
  ArrowRightIcon,
  ChatIcon,
  CharacterIcon,
  HistoryIcon,
  ListIcon,
  MaximizeIcon,
  PencilIcon,
  PlusIcon,
  RefreshIcon,
  SwitchIcon,
  TokenIcon,
  TrashIcon,
  UploadIcon,
  WorkIcon,
} from "../../ui/icon/icon.tsx"
import { SideSheetFrame } from "../../ui/side-sheet-frame/side-sheet-frame.tsx"
import { SkeletonBarSet } from "../../ui/skeleton-bar-set/skeleton-bar-set.tsx"
import { Skeleton } from "../../ui/skeleton/skeleton.tsx"
import { Spinner } from "../../ui/spinner/spinner.tsx"
import { Stack } from "../../ui/stack/stack.tsx"
import { Surface } from "../../ui/surface/surface.tsx"
import { Text } from "../../ui/text/text.tsx"
import { TypingDots } from "../../ui/typing-dot-list/typing-dot-list.tsx"
import { VStack } from "../../ui/v-stack/v-stack.tsx"
import { VisuallyHidden } from "../../ui/visually-hidden/visually-hidden.tsx"
import styles from "./design.module.css"
import { Group } from "./ui-gallery-group.tsx"

const ICONS = [
  UploadIcon,
  TrashIcon,
  PlusIcon,
  SwitchIcon,
  PencilIcon,
  RefreshIcon,
  ArrowRightIcon,
  MaximizeIcon,
  ListIcon,
  HistoryIcon,
  WorkIcon,
  ChatIcon,
  CharacterIcon,
  TokenIcon,
  AchievementIcon,
] as const

const SAMPLE_CRUMBS = [
  { key: "whole", title: "全体", onSelect: () => undefined },
  { key: "server", title: "サーバ", onSelect: () => undefined },
  { key: "report", title: "レポート", onSelect: () => undefined },
] as const

export function LayoutGroups(): ReactElement {
  return (
    <>
      <Group title="Stack・HStack・VStack（向き × 間隔）" parts={["stack", "h-stack", "v-stack"]}>
        <VStack
          element="div"
          name={{ kind: "none" }}
          gap="xs"
          align="start"
          justify="start"
          wrap="nowrap"
          className=""
        >
          <Cell>VStack の1</Cell>
          <Cell>VStack の2</Cell>
        </VStack>
        <Stack
          element="div"
          name={{ kind: "none" }}
          direction="row"
          gap="sm"
          align="center"
          justify="between"
          wrap="nowrap"
          className=""
        >
          <Cell>Stack の1</Cell>
          <Cell>Stack の2</Cell>
        </Stack>
        <HStack
          element="div"
          name={{ kind: "none" }}
          gap="lg"
          align="center"
          justify="start"
          wrap="wrap"
          className=""
        >
          <Cell>横に並ぶ1</Cell>
          <Cell>横に並ぶ2</Cell>
        </HStack>
      </Group>
      <Group title="Icon（口に添える絵）" parts={["icon"]}>
        {ICONS.map((Icon) => (
          <Icon key={Icon.name} />
        ))}
      </Group>
      <Group title="Skeleton（読み込み中の塊）" parts={["skeleton"]}>
        <Skeleton className={styles["design-skeleton"]}>{undefined}</Skeleton>
      </Group>
      <Group title="SkeletonBarSet（読み込み中の3本の帯）" parts={["skeleton-bar-set"]}>
        <SkeletonBarSet className="" label="見本の読み込み中" />
      </Group>
      <Group title="Spinner（回る輪）" parts={["spinner"]}>
        <Spinner className="" />
      </Group>
      <Group title="TypingDots（書いている点）" parts={["typing-dot-list"]}>
        <TypingDots />
      </Group>
      <Group title="VisuallyHidden（画面に出さず読み上げにだけ残す）" parts={["visually-hidden"]}>
        <VisuallyHidden
          element="p"
          role="status"
          aria-live="polite"
          aria-atomic={undefined}
          data-live-announcer={undefined}
        >
          画面には見えない読み上げの文
        </VisuallyHidden>
        <Text element="span" size="secondary" tone="ink-quiet" weight="normal" className="">
          （この行のほかには何も見えない）
        </Text>
      </Group>
      <Group title="SideSheetFrame（サイドシートの面の枠）" parts={["side-sheet-frame"]}>
        <SideSheetFrameSample />
      </Group>
      <Group title="BreadcrumbTrail（default・supporting）" parts={["breadcrumb-trail"]}>
        <BreadcrumbTrail variant="default" label="見本のパンくず" crumbs={SAMPLE_CRUMBS} />
        <BreadcrumbTrail variant="supporting" label="見本の小さいパンくず" crumbs={SAMPLE_CRUMBS} />
      </Group>
    </>
  )
}

function SideSheetFrameSample(): ReactElement {
  const asideRef = useRef<HTMLElement>(null)
  return (
    <div className={styles["design-side-sheet"]}>
      <SideSheetFrame
        domId="design-side-sheet"
        titleId="design-side-sheet-title"
        asideRef={asideRef}
        onKeyDown={() => undefined}
        tabOut={{ afterId: "design-side-sheet", beforeId: "design-side-sheet" }}
        step={{
          previousLabel: "前へ",
          nextLabel: "次へ",
          canPrevious: false,
          canNext: true,
          onStep: () => undefined,
        }}
        onClose={() => undefined}
      >
        <Text element="p" size="body" tone="ink" weight="normal" className="">
          <span id="design-side-sheet-title">面の中身（架空の短い文）</span>
        </Text>
      </SideSheetFrame>
    </div>
  )
}

function Cell(props: { readonly children: ReactNode }): ReactElement {
  return (
    <Surface tone="surface" space="sm" radius="md" shadow="none" className="">
      <Text element="span" size="secondary" tone="ink" weight="normal" className="">
        {props.children}
      </Text>
    </Surface>
  )
}
