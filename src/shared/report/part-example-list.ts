// `report` の部品ごとの `components` の例。例の値はすべて架空。

import { mapValues, omit } from "remeda"
import type { z } from "zod"

import {
  LEAF_COMPONENT_KINDS,
  type LeafComponentKinds,
  type REPORT_COMPONENT_SCHEMAS,
} from "./a2ui-report-catalog.ts"

/** 内容部品の入力から `id`・`component` を除き、写す先の `kind` を足した形（例の鍵は `kind`）。 */
type LeafExamples = {
  readonly [C in keyof LeafComponentKinds as LeafComponentKinds[C]]: Omit<
    z.input<(typeof REPORT_COMPONENT_SCHEMAS)[C]>,
    "id" | "component"
  > & { readonly kind: LeafComponentKinds[C] }
}

const LEAF_BLOCK_EXAMPLES = {
  text: { kind: "text", text: "架空の取り込みは 120 件中 8 件が上限で切れていた。" },
  list: {
    kind: "list",
    style: "flow",
    items: [
      { label: "受付", text: "依頼を1件ずつ受け取る", source: "intake.ts" },
      { label: "検査", text: "形を確かめる", branch: "崩れあり → 差し戻し", branchTone: "ng" },
      { label: "保存", text: "通ったものだけを書く" },
    ],
  },
  table: {
    kind: "table",
    title: "架空の設定の上限を 30 から 60 にすると、切れる件数が 8 から 0 に減る",
    columns: ["上限", "切れた件数", "状態"],
    rows: [
      { cells: ["30", "8", { status: "ng", text: "切れる" }], best: 1 },
      { cells: ["60", { from: "8", to: "0" }, { status: "ok", text: "切れない" }], emphasis: true },
    ],
  },
  matrix: {
    kind: "matrix",
    title: "架空の機能ごとの対応",
    columns: ["手元", "共有"],
    rows: [
      { name: "書き出し", cells: ["ok", { status: "warn", note: "7日まで" }] },
      { name: "読み込み", cells: ["ok", "na"] },
    ],
    emphasisColumn: 0,
    footer: [{ name: "月額", cells: ["0円", "500円"] }],
  },
  compare: {
    kind: "compare",
    title: "架空の手順の前後（relation を省くと対等な2つの versus）",
    relation: "before-after",
    sides: [
      { kind: "points", points: ["手で3回打つ"] },
      { kind: "code", language: "sh", source: "make all" },
    ],
  },
  note: { kind: "note", tone: "warn", text: "架空の書き出しは戻せない。" },
  stats: {
    kind: "stats",
    items: [
      { before: "8", value: "0", label: "切れた件数", better: "down" },
      { value: "120", label: "取り込んだ件数", series: [90, 105, 120] },
      { value: "3", total: "4", label: "通ったフェーズ" },
    ],
  },
  code: { kind: "code", language: "ts", source: "export const LIMIT = 60" },
  mermaid: {
    kind: "mermaid",
    title: "架空の依頼は検査を通ってから保存される",
    source: "sequenceDiagram\n  受付->>検査: 渡す\n  検査->>保存: 通ったもの",
  },
  graph: {
    kind: "graph",
    direction: "LR",
    title: "架空の依頼は検査で2つに分かれる",
    source: "受付 -> 検査: 渡す\n検査 -> 保存: 通ったもの\n検査 -> 差し戻し: 落ちたもの",
  },
  chart: {
    kind: "chart",
    title: "架空の待ち時間に占める受付の割合は 60% から 30% に減った",
    chartKind: "share",
    labels: ["受付", "案内", "会計"],
    series: [
      { name: "対処の前", values: [24, 10, 6] },
      { name: "対処の後", values: [6, 9, 5] },
    ],
  },
  chartGrid: {
    kind: "chartGrid",
    title: "架空の3つの窓口のうち待ち時間が減ったのは2つ",
    chartKind: "bar",
    labels: ["1日目", "2日目", "3日目"],
    panels: [
      { heading: "窓口A", series: [{ name: "待ち時間（秒）", values: [40, 30, 20] }] },
      { heading: "窓口B", series: [{ name: "待ち時間（秒）", values: [35, 25, 15] }] },
      { heading: "窓口C", series: [{ name: "待ち時間（秒）", values: [20, 22, 21] }] },
    ],
  },
  svg: {
    kind: "svg",
    title: "架空の2つの枠の重なり",
    width: 200,
    height: 100,
    shapes: [
      { kind: "rect", x: 10, y: 10, width: 80, height: 60, label: "手元" },
      { kind: "rect", x: 60, y: 30, width: 80, height: 60, label: "共有", tone: "a" },
      { kind: "rect", x: 150, y: 30, width: 40, height: 60, label: "停止", tone: "ng" },
      { kind: "line", x1: 90, y1: 40, x2: 140, y2: 40, arrow: true, label: "写す" },
    ],
    legend: [
      { tone: "a", label: "共有の層" },
      { tone: "ng", label: "止まった層" },
    ],
  },
  timeline: {
    kind: "timeline",
    title: "架空の検査のフェーズが2分延びた",
    rows: [
      { name: "準備", start: "10:00", end: "10:05" },
      {
        name: "検査",
        start: "10:05",
        end: "10:10",
        extra: ["10:12"],
        lane: "検査役",
        tone: "ng",
      },
    ],
    events: [{ at: "10:10", label: "再試" }],
  },
  options: {
    kind: "options",
    title: "架空の保存先の採否",
    items: [
      { name: "種類ごとのファイル", verdict: "adopt", reason: "探す場所が種類で決まる" },
      { name: "1つのファイル", verdict: "reject", reason: "行が多く読み切れない" },
    ],
  },
  optionCompare: {
    kind: "optionCompare",
    title: "架空の設定の保存先の3案",
    options: [
      { name: "案A 種類ごと", summary: "種類ごとにファイルを分ける", verdict: "recommend" },
      { name: "案B 1つ", summary: "全部を1つのファイルに置く" },
      { name: "案C 画面ごと", summary: "画面ごとにファイルを分ける" },
    ],
    criteria: [
      { name: "探す手間", values: ["種類で決まる", "1か所", "画面で決まる"] },
      {
        name: "行の数",
        values: [
          { status: "ok", text: "1ファイル100行" },
          { status: "ng", text: "1ファイル900行" },
          { status: "warn", text: "画面で偏る" },
        ],
      },
    ],
  },
  decisions: {
    kind: "decisions",
    title: "架空の取り込みの3つの論点",
    items: [
      {
        topic: "上限の値",
        adopted: { mark: "1b", name: "60 件" },
        reason: "120 件の架空の入力で切れなかった",
        by: "user",
        rejected: [{ mark: "1a", name: "上限なし", reason: "1回の待ちが読めない" }],
      },
      {
        topic: "失敗の知らせ方",
        adopted: { name: "一覧の頭に1行" },
        reason: "作業を止めずに件数だけを伝えられる",
        by: "delegated",
      },
      {
        topic: "取り込みの時刻",
        adopted: { name: "夜間のまま" },
        by: "writer",
        rejected: [{ name: "昼の毎時", reason: "架空の共有の枠を圧迫する" }],
      },
    ],
  },
  causeChain: {
    kind: "causeChain",
    title: "架空の取り込みが 8 件を落とした原因",
    symptom: { text: "120 件中 8 件が一覧に出ない", evidence: "取り込みの記録に 112 件" },
    links: [
      {
        text: "8 件は検査で落ちていた",
        evidence: "intake.ts:42 の差し戻しが 8 回",
        certainty: "confirmed",
      },
      {
        text: "落ちた 8 件は題が 80 字を超えていた",
        evidence: "落ちた行の題の字数",
        certainty: "confirmed",
      },
      {
        text: "題の上限が古い表示幅のまま残っていた",
        evidence: "limit.ts の上限が 80",
        certainty: "inferred",
        howToVerify: "上限を 120 にして同じ 120 件を取り込む",
      },
    ],
    fix: { text: "題の上限を 120 字にする", state: "proposed" },
    ruledOut: [{ hypothesis: "文字コードの崩れ", reason: "落ちた 8 件も UTF-8 で読めた" }],
  },
  haltPoint: {
    kind: "haltPoint",
    stoppedAt: "架空の取り込みの 3 番目のフェーズ「保存」の 61 件目",
    cause: "題が 80 字を超える行を保存が拒んだ",
    evidence: "`intake.log:88` の上限超え",
    kept: ["検査まで済んだ 120 件の一時ファイル"],
    reverted: ["保存済みの 60 件"],
    needs: "題の上限を 120 字に上げてよいかの判断",
    steps: [
      { name: "読み込み", state: "done" },
      { name: "検査", state: "done" },
      { name: "保存", state: "stopped" },
      { name: "索引", state: "todo" },
    ],
  },
  procedure: {
    kind: "procedure",
    steps: [
      { title: "架空の取り込みを止める", command: "intake stop", result: "ok" },
      {
        title: "上限を 120 に上げる",
        irreversible: true,
        command: "intake config set limit 120",
        expected: "`limit=120` と出る",
        duration: "約1分",
        failures: [
          {
            symptom: "`config locked`",
            remedy: "取り込みが動いているので止め直す",
            command: "intake stop --force",
            backTo: "架空の取り込みを止める",
          },
        ],
      },
    ],
  },
  reviewFindings: {
    kind: "reviewFindings",
    title: "架空の取り込みのレビュー",
    items: [
      {
        severity: "major",
        title: "上限を超えた入力で最後の行が落ちる",
        location: "intake/write.ts:77",
        detail: "61 件目以降が黙って捨てられ、利用者に知らせが出ない",
        reproduction: "$ intake --limit 60 sample-120.json\n保存 60 件・捨てた 60 件（知らせなし）",
        state: "open",
      },
      {
        severity: "minor",
        title: "失敗の文言に件数が無い",
        location: "intake/notice.ts:12",
        state: "fixed",
      },
    ],
    dismissed: [{ title: "文字コードの崩れ", reason: "落ちた行も UTF-8 で読めた" }],
  },
  taskGraph: {
    kind: "taskGraph",
    title: "登録した架空の 4 件の依存",
    tasks: ["T-31", "T-32", "T-33", "T-34"],
    edges: [
      ["T-31", "T-33"],
      ["T-32", "T-33"],
      ["T-33", "T-34"],
    ],
  },
  claims: {
    kind: "claims",
    items: [
      { claim: "架空の上限は 60 で足りる", certainty: "confirmed", basis: "120 件で切れなかった" },
      {
        claim: "件数が倍でも足りる",
        certainty: "inferred",
        howToVerify: "240 件の架空の入力で取り込みを打つ",
      },
      {
        question: "上限はどこで決まる?",
        claim: "架空の設定ファイルの 1 か所だけ",
        certainty: "confirmed",
        source: "`config/sample.ts:12`",
      },
    ],
  },
  image: {
    kind: "image",
    path: "shots/sample.png",
    caption: "架空の一覧の行が3行から5行に増えた",
    notes: ["右上のバッジに件数が出る"],
  },
  shots: {
    kind: "shots",
    title: "架空の一覧の 2 場面を確かめた",
    items: [
      { path: "shots/wide.png", label: "絞り込み 2 件", width: 1400, status: "ok" },
      { path: "shots/narrow.png", label: "スマホ幅", width: 390, status: "warn" },
    ],
  },
  samples: {
    kind: "samples",
    title: "架空の一覧の表示は 10 回の中央値で目標を 0.3 秒上回る",
    values: [1.2, 1.4, 1.3, 1.1, 1.5, 1.3, 1.2, 1.6, 1.4, 1.3],
    unit: "秒",
    label: "表示までの時間",
    target: { value: 1, label: "目標" },
  },
  plot: {
    kind: "plot",
    question: "どの日の待ち時間を先に詰めるか",
    data: [
      { name: "日", type: "O", values: ["1日目", "2日目", "3日目"] },
      { name: "待ち時間（秒）", type: "Q", values: [40, 30, 20] },
    ],
    relation: "compare",
  },
  quote: { kind: "quote", text: "架空の一文", source: "架空の出典" },
  descriptionList: {
    kind: "descriptionList",
    items: [
      { term: "架空の上限", description: "60" },
      { term: "読み込む場所", description: "`架空.ts`" },
    ],
  },
  trace: {
    kind: "trace",
    items: [
      { title: "架空の設定の読み込みの順を確かめた", status: "ok", supplement: "架空.ts:42" },
      {
        title: "120 件で架空の取り込みを打ち、8 件が切れた",
        status: "ng",
        supplement: "2.1 秒",
        output: "架空: 38 件中 30 件を読んだ（上限）",
      },
      { title: "720 幅の架空の画面で件数を見る", status: "notStarted", supplement: "未着手" },
    ],
  },
  markdown: { kind: "markdown", markdown: "架空の **一行**" },
} satisfies LeafExamples

/** 内容部品の例。塊の例から `kind` を除き、`id` と `component` を足す。 */
const LEAF_EXAMPLES = mapValues(LEAF_COMPONENT_KINDS, (kind, component) => [
  { id: "p1", component, ...omit(LEAF_BLOCK_EXAMPLES[kind], ["kind"]) },
])

/** 部品の名前ごとの `components` の例。根と節と配置の部品は、子の ID が例の中で閉じるように内容部品を添える。 */
export const PART_EXAMPLES = {
  ...LEAF_EXAMPLES,
  Chart: [
    ...LEAF_EXAMPLES.Chart,
    {
      id: "p2",
      component: "Chart",
      title: "架空の申し込みは確認の返事の段で半分以上が止まる",
      chartKind: "funnel",
      labels: ["案内を開いた", "申し込んだ", "確認に返事をした", "利用を始めた"],
      series: [{ name: "残った人数（人）", values: [1200, 800, 340, 300] }],
      emphasis: ["確認に返事をした"],
    },
  ],
  Samples: [
    ...LEAF_EXAMPLES.Samples,
    {
      id: "p2",
      component: "Samples",
      title: "架空の検索の応答は 20 回のうち 5・12・18 回目だけ 300 ms を超えた",
      values: [
        182, 176, 190, 185, 320, 179, 188, 183, 177, 186, 181, 335, 184, 178, 189, 180, 187, 310,
        183, 179,
      ],
      unit: "ms",
      label: "応答時間",
      axis: "order",
      target: [
        { value: 200, label: "目標" },
        { value: 180, label: "前回" },
      ],
      better: "down",
    },
  ],
  Report: [
    {
      id: "root",
      component: "Report",
      conclusion: ["架空の取り込みは上限を 60 にすると切れなくなった。"],
      figureNone: "short-answer",
      sources: [{ id: "s1", title: "架空の取り込みの仕様", url: "https://example.com/spec" }],
      children: ["s1"],
    },
    { id: "s1", component: "Section", heading: "架空の結果", children: ["p1"] },
    {
      id: "p1",
      component: "Paragraph",
      text: "架空の取り込みは 120 件すべてが通った。{{cite: s1}}",
    },
  ],
  Slide: [
    {
      id: "root",
      component: "Report",
      conclusion: ["架空の取り込みは上限を 60 にすると切れなくなった。"],
      children: ["s1", "s2"],
    },
    {
      id: "s1",
      component: "Slide",
      heading: "架空の取り込みは上限を 60 にすると切れる件数が 0 件になる",
      visual: "c1",
      text: "p1",
    },
    {
      id: "c1",
      component: "Chart",
      title: "架空の上限ごとに切れた件数",
      chartKind: "bar",
      labels: ["上限 30", "上限 60"],
      series: [{ name: "切れた件数", values: [8, 0] }],
    },
    {
      id: "p1",
      component: "Paragraph",
      text: "架空の取り込みは上限 30 では 120 件中 8 件が切れ、上限 60 では切れなかった。",
    },
    {
      id: "s2",
      component: "Slide",
      heading: "架空の読み込みの時間は上限を上げても変わらない",
      text: "p2",
      details: ["t1"],
    },
    {
      id: "p2",
      component: "Paragraph",
      text: "架空の読み込みは上限 30 でも 60 でも 2.1 秒だった。",
    },
    {
      id: "t1",
      component: "Table",
      title: "架空の上限ごとの読み込みの時間",
      columns: ["上限", "秒"],
      rows: [
        ["30", "2.1"],
        ["60", "2.1"],
      ],
    },
  ],
  Section: [
    { id: "s1", component: "Section", heading: "架空の結果", children: ["p1", "n1"] },
    { id: "p1", component: "Paragraph", text: "架空の取り込みは 120 件すべてが通った。" },
    { id: "n1", component: "Note", tone: "warn", text: "架空の書き出しは戻せない。" },
  ],
  Grid: [
    { id: "g1", component: "Grid", children: ["t1", "t2", "t3"] },
    {
      id: "t1",
      component: "Table",
      title: "架空の lint（秒）",
      columns: ["回", "秒"],
      rows: [
        ["前", "31"],
        ["後", "30"],
      ],
    },
    {
      id: "t2",
      component: "Table",
      title: "架空の型の検査（秒）",
      columns: ["回", "秒"],
      rows: [
        ["前", "48"],
        ["後", "71"],
      ],
    },
    {
      id: "t3",
      component: "Table",
      title: "架空の単体（秒）",
      columns: ["回", "秒"],
      rows: [
        ["前", "120"],
        ["後", "118"],
      ],
    },
  ],
  Tabs: [
    {
      id: "t1",
      component: "Tabs",
      tabs: [
        { title: "案A", child: "p1" },
        { title: "案B", child: "p2" },
      ],
    },
    { id: "p1", component: "Paragraph", text: "架空の案Aの説明。" },
    { id: "p2", component: "Paragraph", text: "架空の案Bの説明。" },
  ],
  ParameterSlider: [
    { id: "s1", component: "Section", heading: "架空の上限", children: ["w1", "p1"] },
    {
      id: "w1",
      component: "ParameterSlider",
      name: "limit",
      label: "架空の上限",
      min: 20,
      max: 120,
      step: 20,
      initial: 60,
    },
    {
      id: "p1",
      component: "Paragraph",
      text: { call: "format", args: { template: "上限 ${limit} 件で読み込む。" } },
    },
  ],
  ParameterCheckBox: [
    { id: "s1", component: "Section", heading: "架空の条件", children: ["w1", "p1"] },
    {
      id: "w1",
      component: "ParameterCheckBox",
      name: "strict",
      label: "架空の厳しい検査を含める",
      initial: false,
    },
    {
      id: "p1",
      component: "Paragraph",
      text: { call: "expr", args: { source: 'strict ? "厳しい検査を含める。" : "含めない。"' } },
    },
  ],
} satisfies Record<keyof typeof REPORT_COMPONENT_SCHEMAS | "Slide", readonly unknown[]>
