// `ui/` の部品を、状態ごとに代表を選んで並べる。

import type { ReactElement } from "react"

import { Avatar } from "../../ui/avatar/avatar.tsx"
import { Badge } from "../../ui/badge/badge.tsx"
import { Button } from "../../ui/button/button.tsx"
import { ClickableCard } from "../../ui/clickable-card/clickable-card.tsx"
import { CodeBlock } from "../../ui/code-block/code-block.tsx"
import { Collapsible } from "../../ui/collapsible/collapsible.tsx"
import { CopyIconButton } from "../../ui/copy-icon-button/copy-icon-button.tsx"
import { Disclosure } from "../../ui/disclosure/disclosure.tsx"
import { Divider } from "../../ui/divider/divider.tsx"
import { ExpandButton } from "../../ui/expand-button/expand-button.tsx"
import { SaveButton } from "../../ui/expand-button/save-button.tsx"
import { FirstNoteList } from "../../ui/first-note-list/first-note-list.tsx"
import { Heading } from "../../ui/heading/heading.tsx"
import { CheckIcon, CopyIcon } from "../../ui/icon/icon.tsx"
import { Kbd } from "../../ui/kbd/kbd.tsx"
import { List, ListItem } from "../../ui/list/list.tsx"
import { MetadataList, MetadataListItem } from "../../ui/metadata-list/metadata-list.tsx"
import { Note } from "../../ui/note/note.tsx"
import { Quote } from "../../ui/quote/quote.tsx"
import { RowButton } from "../../ui/row-button/row-button.tsx"
import { ShareBar } from "../../ui/share-bar/share-bar.tsx"
import { SmallIconButton } from "../../ui/small-icon-button/small-icon-button.tsx"
import { StatusDot } from "../../ui/status-dot/status-dot.tsx"
import { StatusIcon } from "../../ui/status-icon/status-icon.tsx"
import {
  CommandFrame,
  ConditionBox,
  Flash,
  RaisedPanel,
  StepNumber,
  StepRail,
} from "../../ui/step-face/step-face.tsx"
import { Step, Stepper } from "../../ui/stepper/stepper.tsx"
import { Surface } from "../../ui/surface/surface.tsx"
import {
  Table,
  TableCell,
  TableFoot,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableRows,
} from "../../ui/table/table.tsx"
import { Text } from "../../ui/text/text.tsx"
import { VStack } from "../../ui/v-stack/v-stack.tsx"
import styles from "./design.module.css"
import { Group } from "./ui-gallery-group.tsx"
import { InputGroups } from "./ui-gallery-input.tsx"
import { LayoutGroups } from "./ui-gallery-layout.tsx"
import { OverlayGroups } from "./ui-gallery-overlay.tsx"

const BADGE_TONES = [
  "neutral",
  "ok",
  "warn",
  "ng",
  "accent",
  "emphasis",
  "outline-emphasis",
  "outline-neutral",
] as const
const CLICKABLE_CARD_TONES = ["plain", "accent", "danger", "dashed"] as const
const STATUS_DOT_TONES = ["accent", "ok", "ng", "neutral"] as const
const STATUS_ICON_STATUSES = ["ok", "warn", "ng", "na"] as const
const DIVIDER_TONES = ["strong", "soft", "ng", "warn"] as const
const SURFACE_TONES = ["surface", "accent", "ground"] as const
const SURFACE_RADII = ["sm", "md", "lg", "xl"] as const
const SURFACE_SHADOWS = ["none", "raised", "overlay"] as const
const NOTE_TONES = ["info", "warn", "ng", "ask"] as const
const BUTTON_VARIANTS = [
  "primary",
  "secondary",
  "destructive",
  "ghost",
  "warning",
  "outline",
  "text-link",
  "fold-head",
] as const

export function UiGallery(): ReactElement {
  return (
    <VStack
      element="div"
      name={{ kind: "none" }}
      gap="lg"
      align="stretch"
      justify="start"
      wrap="nowrap"
      className=""
    >
      <Group title="Surface（地 × 影・角丸）" parts={["surface"]}>
        {SURFACE_TONES.flatMap((tone) =>
          SURFACE_SHADOWS.map((shadow) => (
            <Surface
              key={`${tone}-${shadow}`}
              tone={tone}
              space="md"
              radius="lg"
              shadow={shadow}
              className=""
            >
              <Text element="span" size="secondary" tone="ink" weight="normal" className="">
                {tone} / {shadow}
              </Text>
            </Surface>
          )),
        )}
        {SURFACE_RADII.map((radius) => (
          <Surface
            key={`radius-${radius}`}
            tone="surface"
            space="md"
            radius={radius}
            shadow="none"
            className=""
          >
            <Text element="span" size="secondary" tone="ink" weight="normal" className="">
              radius {radius}
            </Text>
          </Surface>
        ))}
      </Group>
      <Group title="Badge（色）" parts={["badge"]}>
        {BADGE_TONES.map((tone) => (
          <Badge key={tone} tone={tone} className="">
            {tone}
          </Badge>
        ))}
      </Group>
      <Group title="Avatar（頭文字）" parts={["avatar"]}>
        <Avatar name="つくもの精霊" />
        <Avatar name="tsukumo" />
      </Group>
      <Group title="ClickableCard（縁）" parts={["clickable-card"]}>
        {CLICKABLE_CARD_TONES.map((tone) => (
          <ClickableCard key={tone} label={tone} tone={tone} onClick={() => {}} className="">
            <Text element="span" size="secondary" tone="ink" weight="normal" className="">
              {tone}
            </Text>
          </ClickableCard>
        ))}
      </Group>
      <Group title="StatusDot（色）" parts={["status-dot"]}>
        {STATUS_DOT_TONES.map((tone) => (
          <span key={tone} className={styles["design-row"]}>
            <StatusDot tone={tone} label={tone} />
            <Text element="span" size="secondary" tone="ink-quiet" weight="normal" className="">
              {tone}
            </Text>
          </span>
        ))}
      </Group>
      <Group title="StatusIcon（状態の図柄）" parts={["status-icon"]}>
        {STATUS_ICON_STATUSES.map((status) => (
          <span key={status} className={styles["design-row"]}>
            <StatusIcon status={status} label={status} />
            <Text element="span" size="secondary" tone="ink-quiet" weight="normal" className="">
              {status}
            </Text>
          </span>
        ))}
      </Group>
      <Group title="ShareBar（区間の割合）" parts={["share-bar"]}>
        <ShareBar
          segments={[
            { tone: "ng", count: 2 },
            { tone: "warn", count: 2 },
            { tone: "neutral", count: 1 },
          ]}
          label="2・2・1 の割合"
          className=""
        />
      </Group>
      <Group title="Divider（濃さ × 向き）" parts={["divider"]}>
        {DIVIDER_TONES.map((tone) => (
          <div key={tone} className={styles["design-row"]}>
            <Divider tone={tone} orientation="horizontal" className="" />
            <Text element="span" size="secondary" tone="ink-quiet" weight="normal" className="">
              {tone}
            </Text>
            <Divider
              tone={tone}
              orientation="vertical"
              className={styles["design-vertical-rule"]}
            />
          </div>
        ))}
      </Group>
      <Group title="Button（種類 × 押せる・押せない）" parts={["button"]}>
        {BUTTON_VARIANTS.flatMap((variant) =>
          [false, true].map((disabled) => (
            <Button
              key={`${variant}-${String(disabled)}`}
              variant={variant}
              size="action"
              pressed="none"
              disabled={disabled}
              disclosure={{ kind: "none" }}
              className=""
              onClick={() => {}}
            >
              {variant}
              {disabled ? "（押せない）" : ""}
            </Button>
          )),
        )}
        <Button
          variant="outline"
          size="action"
          pressed="on"
          disabled={false}
          disclosure={{ kind: "none" }}
          className=""
          onClick={() => {}}
        >
          outline（押された状態）
        </Button>
      </Group>
      <Group title="Disclosure（閉じている・開いている）" parts={["disclosure"]}>
        {[false, true].map((open) => (
          <Disclosure
            key={String(open)}
            open={open}
            gap="block"
            summarySize="label"
            className=""
            summaryClassName=""
            summary={open ? "開いている" : "閉じている"}
          >
            <Text element="p" size="secondary" tone="ink" weight="normal" className="">
              開くと出る中身
            </Text>
          </Disclosure>
        ))}
      </Group>
      <Group title="RowButton（一覧の行）" parts={["row-button"]}>
        <RowButton hover="self" className="" onClick={() => {}}>
          休み
        </RowButton>
        <RowButton hover="self" disabled className="" onClick={() => {}}>
          押せない
        </RowButton>
        <RowButton
          hover="self"
          disclosure={{ kind: "expander", expanded: true }}
          className=""
          onClick={() => {}}
        >
          開いた行
        </RowButton>
        <RowButton hover="container" className="" onClick={() => {}}>
          触れたときの地を器が塗る行
        </RowButton>
      </Group>
      <Group title="ExpandButton（広げる）" parts={["expand-button"]}>
        <ExpandButton className="" onClick={() => {}} />
        <SaveButton placement="head" state="idle" className="" onClick={() => {}} />
      </Group>
      <Group title="SmallIconButton（絵だけの小さなボタン）" parts={["small-icon-button"]}>
        <SmallIconButton label="コピー" tooltip="コピー" onClick={() => {}}>
          <CopyIcon />
        </SmallIconButton>
        <SmallIconButton label="コピーしました" tooltip="コピー" onClick={() => {}}>
          <CheckIcon />
        </SmallIconButton>
      </Group>
      <Group title="CopyIconButton（文を写す）" parts={["copy-icon-button"]}>
        <CopyIconButton text="写す文" />
      </Group>
      <Group title="Heading・Text（字の段）" parts={["heading", "text"]}>
        <Heading level={3} tone="ink" weight="bold" className="">
          見出し
        </Heading>
        <Text element="span" size="body" tone="ink" weight="normal" className="">
          本文
        </Text>
        <Text element="span" size="secondary" tone="ink-quiet" weight="normal" className="">
          補足
        </Text>
        <Text element="span" size="label" tone="accent" weight="semibold" className="">
          ラベル
        </Text>
      </Group>
      <Group title="Table（見出し・本体・合計）" parts={["table"]}>
        <Table>
          <TableHead>
            <TableRow className="" header>
              <TableHeaderCell align="left" sort="unspecified" hidden={false} scope="col">
                名前
              </TableHeaderCell>
              <TableHeaderCell align="right" sort="ascending" hidden={false} scope="col">
                件数
              </TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableRows>
            <TableRow className="" header={false}>
              <TableCell align="left" className="" hidden={false} span={1}>
                設計
              </TableCell>
              <TableCell align="right" className="" hidden={false} span={1}>
                12
              </TableCell>
            </TableRow>
          </TableRows>
          <TableFoot>
            <TableRow className="" header={false}>
              <TableCell align="left" className="" hidden={false} span={1}>
                合計
              </TableCell>
              <TableCell align="right" className="" hidden={false} span={1}>
                12
              </TableCell>
            </TableRow>
          </TableFoot>
        </Table>
      </Group>
      <Group title="Quote（本文 × 出典）" parts={["quote"]}>
        <Quote source="— 架空の出典">架空の引用の文</Quote>
      </Group>
      <Group title="Note（種類）" parts={["note"]}>
        {NOTE_TONES.map((tone) => (
          <Note key={tone} tone={tone} title={tone} className="">
            架空の注記の本文
          </Note>
        ))}
      </Group>
      <Group title="List（長いラベルは折り返す）" parts={["list"]}>
        <List hasDividers numbered={false} textSize="standard">
          <ListItem
            mark="●"
            label="架空の長いラベルの項目で、器の幅を越えても1行で切れずに折り返して全文が読めることを確かめるために、わざと同じような言い回しを重ねて長くしてある。折り返した2行目も、1行目の頭にそろって読める"
            description="架空の説明の行。行の高さは本文の読みやすい高さにそろう"
            end="済"
          />
          <ListItem label="短いラベル" />
        </List>
        <List hasDividers={false} numbered={false} textSize="compact">
          <ListItem mark="✓" label="詰めた段。字は手順の行と同じ大きさ" end="済" />
          <ListItem mark="●" label="詰めた段の2行目" description="説明の行も同じ字の大きさ" />
        </List>
      </Group>
      <Group title="MetadataList（名前と値）" parts={["metadata-list"]}>
        <MetadataList title="架空の見出し">
          <MetadataListItem label="名前">架空の値</MetadataListItem>
          <MetadataListItem label="場所">架空の場所</MetadataListItem>
        </MetadataList>
      </Group>
      <Group title="Stepper（手順）" parts={["stepper"]}>
        <Stepper
          progress={{ kind: "progress", activeStep: 1, emphasizeActive: false }}
          label="架空の手順"
          density="balanced"
          textSize="standard"
        >
          <Step step={0} label="架空の1つ目">
            架空の1つ目の本文
          </Step>
          <Step step={1} label="架空の2つ目">
            架空の2つ目の本文
          </Step>
          <Step step={2} label="架空の3つ目" />
        </Stepper>
        <Stepper
          progress={{ kind: "progress", activeStep: 1, emphasizeActive: true }}
          label="強調つきの手順"
          density="compact"
          textSize="standard"
        >
          <Step step={0} label="済んだフェーズ" />
          <Step step={1} label="今のフェーズ" />
          <Step step={2} label="これからのフェーズ" />
        </Stepper>
        <Stepper
          progress={{ kind: "sequence" }}
          label="進み具合の無い並び"
          density="balanced"
          textSize="standard"
        >
          <Step step={0} label="架空の受け取り" alwaysNumbered>
            架空の受け取りの本文
          </Step>
          <Step step={1} label="架空の検査" alwaysNumbered>
            架空の検査の本文
          </Step>
          <Step step={2} label="架空の記録" alwaysNumbered />
        </Stepper>
      </Group>
      <Group title="StepFace（番号つきの手順の顔）" parts={["step-face"]}>
        <StepRail value={1} connected={false} className="" />
        <StepNumber value={2} size="sm" />
        <Flash count={0} onEnd={() => {}}>
          架空の手順の題
        </Flash>
        <ConditionBox>架空の条件のときだけ</ConditionBox>
        <CommandFrame
          text="kagami init ~/work"
          action={<CopyIconButton text="kagami init ~/work" />}
        />
        <RaisedPanel className="">架空の対処</RaisedPanel>
      </Group>
      <Group title="Collapsible（開いた形・閉じた形）" parts={["collapsible"]}>
        <Collapsible trigger="開いた形" defaultOpen>
          架空の本文。字の大きさは本文の段にそろう
        </Collapsible>
        <Collapsible trigger="閉じた形" defaultOpen={false}>
          架空の本文
        </Collapsible>
      </Group>
      <Group title="CodeBlock（長い行は横にスクロール）" parts={["code-block"]}>
        <CodeBlock
          language="typescript"
          code={`const sample = "架空の非常に長い行がここに入り、折り返さず横にスクロールして読めることを確かめるための文字列を続ける、続ける、続ける、続ける、続ける"\nconsole.log(sample)`}
        />
      </Group>
      <Group title="Kbd（キー）" parts={["kbd"]}>
        <Kbd keys="mod+k" />
        <Kbd keys="shift+enter" />
      </Group>
      <Group title="FirstNoteList（初回だけの説明）" parts={["first-note-list"]}>
        <FirstNoteList
          notes={[{ id: "design-first-note", text: "架空の初回の説明" }]}
          onAcknowledge={() => undefined}
        />
      </Group>
      <InputGroups />
      <OverlayGroups />
      <LayoutGroups />
    </VStack>
  )
}
