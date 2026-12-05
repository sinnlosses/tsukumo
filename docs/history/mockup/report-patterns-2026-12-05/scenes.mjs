// パターン別のレポートの見本の題材。中身はすべて架空（架空のノートのアプリ「しおりノート」）。
// now は今のコンポーネントだけで書いた形、plan は主役のコンポーネントを差し込む形。
// inserts の component と props が、提案するコンポーネントとその引数に当たる。

const speech = (text) => ({ text, expression: "proud" })
const ok = (label, figure, command, supports) => ({
  status: "ok",
  label,
  figure,
  command,
  detail: "",
  howToVerify: "",
  ...(supports === undefined ? {} : { supports }),
})

// ---- 変更（画面） ----
const changeRoot = (children, checks) => ({
  id: "root",
  component: "Report",
  task: { id: "T-311", name: "検索結果にタグと期間の絞り込みを足す", outcome: "finished", genre: "screen" },
  conclusion: [
    "検索結果の上に、タグと期間で絞り込む札が出るようになった。",
    "絞り込みの条件は URL に残り、再読み込みしても保たれる。",
  ],
  checks,
  figure: "fig",
  notDone: ["絞り込みの条件に名前を付けて保存する機能"],
  children,
  nextSteps: [{ name: "隣の改善", draft: "絞り込みの条件を保存できるようにして。" }],
  closing: speech("前後の画面から見てね。"),
})
const changeFigure = {
  id: "fig",
  component: "Compare",
  title: "検索結果の上に絞り込みの札が加わった",
  relation: "before-after",
  sides: [
    { kind: "image", path: "shots/before.png" },
    { kind: "image", path: "shots/after.png" },
  ],
}
const changeUrlSection = [
  { id: "s2", component: "Section", heading: "条件は URL に保存する", children: ["t2"] },
  {
    id: "t2",
    component: "Table",
    title: "URL と再読み込み後の条件",
    columns: ["名前", "前から後"],
    rows: [
      ["URL", { from: "/search?q=議事録", to: "/search?q=議事録&tag=会議&span=month" }],
      ["再読み込み後の条件", { from: "消える", to: "保たれる" }],
    ],
  },
]
const CHANGE = {
  key: "change",
  name: "変更",
  question: "何がどう変わったか",
  action: "受け入れるか、修正を依頼する",
  lead: "前後の対（Compare）＋ 確認済みの場面（Shots・新設）",
  request: "検索結果をタグと期間で絞り込めるようにして（架空の依頼）",
  now: {
    components: [
      changeRoot(
        ["s1", "s2"],
        [
          ok("単体テスト", "231 件", "pnpm run test"),
          ok("画面の通しのテスト", "12 件", "pnpm run test:e2e"),
          ok("6 場面の撮影", "6 場面", "node scripts/shoot-search.ts", ["s1"]),
        ],
      ),
      changeFigure,
      { id: "s1", component: "Section", heading: "6 場面で表示が崩れなかった", children: ["t1", "g1"] },
      {
        id: "t1",
        component: "Table",
        title: "撮影した場面",
        columns: ["場面", "幅", "結果"],
        rows: [
          ["絞り込み 2 件", "1400", { status: "ok", text: "崩れなし" }],
          ["該当なし", "1400", { status: "ok", text: "崩れなし" }],
          ["条件 8 件で折り返し", "1400", { status: "ok", text: "崩れなし" }],
          ["長いタグ名", "1400", { status: "ok", text: "崩れなし" }],
          ["キーボードの操作", "1400", { status: "ok", text: "崩れなし" }],
          ["スマホ幅", "390", { status: "ok", text: "崩れなし" }],
        ],
      },
      { id: "g1", component: "Grid", children: ["pc1", "pc2"] },
      { id: "pc1", component: "Picture", path: "shots/s-empty.png", caption: "該当なしの場面" },
      { id: "pc2", component: "Picture", path: "shots/s-phone.png", caption: "スマホ幅の場面" },
      ...changeUrlSection,
    ],
  },
  plan: {
    components: [
      changeRoot(
        ["s2"],
        [
          ok("単体テスト", "231 件", "pnpm run test"),
          ok("画面の通しのテスト", "12 件", "pnpm run test:e2e"),
          ok("6 場面の撮影", "6 場面", "node scripts/shoot-search.ts"),
        ],
      ),
      changeFigure,
      ...changeUrlSection,
    ],
    inserts: [
      {
        at: { kind: "after-figure" },
        tight: true,
        component: "shots",
        props: {
          number: "図",
          title: "確認済みの 6 場面（選択した場面が図1 に出る）",
          items: [
            { picture: "after", label: "絞り込み 2 件", sub: "1400 幅", status: "ok", current: true },
            { picture: "s-empty", label: "該当なし", sub: "1400 幅", status: "ok" },
            { picture: "s-many", label: "条件 8 件", sub: "1400 幅", status: "ok" },
            { picture: "s-long", label: "長いタグ名", sub: "1400 幅", status: "ok" },
            { picture: "s-focus", label: "キー操作", sub: "1400 幅", status: "ok" },
            { picture: "s-phone", label: "スマホ幅", sub: "390 幅", status: "ok" },
          ],
        },
      },
    ],
  },
}

// ---- 診断 ----
const diagnosisRoot = (extra) => ({
  id: "root",
  component: "Report",
  task: { id: "T-204", name: "夜間だけ同期が失敗する原因を調べて直す", outcome: "finished", genre: "diagnosis" },
  conclusion: [
    "夜間の同期の失敗は、バックアップ中の書き込み待ちが再試行の合計より長いことが原因だった。",
    "再試行の待ちを伸ばし、3 夜ぶんの記録の再生で失敗が 0 件になった。",
  ],
  checks: [
    ok("単体テスト", "214 件", "pnpm run test"),
    ok("3 夜ぶんの記録の再生", "失敗 0 件", "node scripts/replay-sync.ts --nights 3", ["s1"]),
    {
      status: "unobserved",
      label: "本番の夜間の同期",
      figure: "",
      command: "",
      detail: "今夜 02:00 の回を待つ必要がある",
      howToVerify: "明朝、同期の記録に failed が無いことを確認する",
    },
  ],
  notDone: ["バックアップの時刻の変更"],
  nextSteps: [{ name: "監視", draft: "明朝の同期の記録を確認して。" }],
  closing: speech("原因の連鎖の図から見てね。"),
  ...extra,
})
const diagnosisFixSection = [
  { id: "s1", component: "Section", heading: "再試行の設定を 3 点変更した", children: ["t1", "c1"] },
  {
    id: "t1",
    component: "Table",
    title: "再試行の設定",
    columns: ["名前", "前から後"],
    rows: [
      ["待ち方", { from: "固定 200ms", to: "指数（最大 60 秒）" }],
      ["回数（回）", { from: "3", to: "8" }],
      ["合計の待ち（秒）", { from: "0.6", to: "約 127" }],
    ],
  },
  {
    id: "c1",
    component: "Code",
    language: "ts",
    path: "src/sync/retry.ts",
    source: "export const RETRY = { base: 200, factor: 2, max: 60_000, attempts: 8 }",
  },
]
const diagnosisClaims = [
  { id: "s3", component: "Section", heading: "確かめていないこと", children: ["cl"] },
  {
    id: "cl",
    component: "Claims",
    items: [
      {
        claim: "ノートが 5 万件を超えるとロックの保持が 60 秒を超える",
        certainty: "inferred",
        basis: "保持時間は件数にほぼ比例していた",
        howToVerify: "件数を増やした控えでバックアップを計測する",
      },
    ],
  },
]
const DIAGNOSIS = {
  key: "diagnosis",
  name: "診断",
  question: "なぜ起きたか",
  action: "原因に納得して、対処を承認する",
  lead: "原因の連鎖（CauseChain・新設）",
  request: "夜間だけ同期が失敗する原因を調べて直して（架空の依頼）",
  now: {
    components: [
      diagnosisRoot({ figure: "fig", children: ["s1", "s2", "s3"] }),
      {
        id: "fig",
        component: "Graph",
        direction: "LR",
        title: "失敗までの流れ",
        source:
          "夜間のバックアップ -> 書き込みロック: 約 40 秒保持する\n書き込みロック -> 同期の書き込み: 待たせる\n同期の書き込み -> 再試行 3 回: 拒否される\n再試行 3 回 -> 同期の失敗: 合計 0.6 秒で断念する",
      },
      ...diagnosisFixSection,
      { id: "s2", component: "Section", heading: "ほかの原因は記録から除外した", children: ["tr"] },
      {
        id: "tr",
        component: "Trace",
        items: [
          { title: "ネットワークの切断", status: "ng", output: "接続エラーの行は 3 夜で 0 件", supplement: "失敗の行はどれも SQLITE_BUSY だった" },
          { title: "認証の期限切れ", status: "ng", output: "トークンの期限は 14 日先", supplement: "期限までの日数に余裕がある" },
          { title: "バックアップとの競合", status: "ok", output: "失敗の時刻が 3 夜とも 02:00:03〜02:00:41", supplement: "バックアップの開始と終了に重なる" },
        ],
      },
      ...diagnosisClaims,
    ],
  },
  plan: {
    components: [diagnosisRoot({ children: ["s1", "s3"] }), ...diagnosisFixSection, ...diagnosisClaims],
    inserts: [
      {
        at: { kind: "lead" },
        component: "causeChain",
        props: {
          number: "図",
          title: "症状から根本の原因までの連鎖",
          symptom: {
            text: "夜間の同期が 3 夜つづけて失敗した",
            evidence: "同期の記録に `failed` が 3 件。時刻は 3 夜とも 02:00:03〜02:00:41",
          },
          links: [
            {
              text: "同期の書き込みが `SQLITE_BUSY` で拒否されている",
              evidence: "失敗した 3 件の全部に同じエラーが残る（`logs/sync.log`）",
              certainty: "confirmed",
            },
            {
              text: "同じ時刻に、定期バックアップが書き込みロックを約 40 秒保持する",
              evidence: "`logs/backup.log` の lock acquired 02:00:03・released 02:00:41",
              certainty: "confirmed",
            },
            {
              text: "再試行の合計（0.6 秒）が、ロックの保持時間（約 40 秒）より短い",
              evidence: "`src/sync/retry.ts:12` の待ちは固定 200ms・3 回",
              certainty: "confirmed",
            },
          ],
          fix: {
            text: "再試行を指数の待ち（最大 60 秒・8 回）に変更した",
            evidence: "合計の待ちは 0.6 秒から約 127 秒。3 夜ぶんの記録の再生で失敗 0 件",
            state: "done",
          },
          ruledOut: [
            { hypothesis: "ネットワークの切断", reason: "接続エラーの行は 3 夜で 0 件" },
            { hypothesis: "認証の期限切れ", reason: "トークンの期限は 14 日先" },
          ],
        },
      },
    ],
  },
}

// ---- 提案 ----
const proposalRoot = (extra) => ({
  id: "root",
  component: "Report",
  conclusion: [
    "絞り込みの置き場所は、案A（検索欄の下の札）を推奨する。",
    "3 案の見本を作成し、画面の広さ・操作の整合・スマホ幅・工数の 4 観点で比較した。",
  ],
  checks: [],
  favor: "絞り込みの置き場所を 1 つ選んでください。",
  favorOptions: [
    { name: "案A 検索欄の下の札", draft: "案A（検索欄の下の札）で進めて。", result: "実装のタスクを 2 件登録する", recommended: true },
    { name: "案B 左の列", draft: "案B（左の列）で進めて。", result: "一覧の幅の調整を含めて 3 件登録する" },
    { name: "案C 検索欄の中", draft: "案C（検索欄の中）で進めて。", result: "入力欄の作り直しを含めて 4 件登録する" },
  ],
  closing: speech("3 案の見本から見てね。"),
  ...extra,
})
const PROPOSAL = {
  key: "proposal",
  name: "提案",
  question: "どれを選ぶか",
  action: "案を 1 つ選ぶ",
  lead: "選択肢の比較（OptionCompare・新設）",
  request: "絞り込みの置き場所を 3 案で比較して（架空の依頼）",
  now: {
    components: [
      proposalRoot({ figure: "fig", children: ["s1", "s2", "s3"] }),
      {
        id: "fig",
        component: "Compare",
        title: "推奨の案A と次点の案B の見本",
        sides: [
          { kind: "image", path: "shots/optA.png", heading: "案A 検索欄の下の札" },
          { kind: "image", path: "shots/optB.png", heading: "案B 左の列" },
        ],
      },
      { id: "s1", component: "Section", heading: "案C は検索欄が狭くなる", children: ["pc"] },
      { id: "pc", component: "Picture", path: "shots/optC.png", caption: "案C 検索欄の中に条件を入れた見本" },
      { id: "s2", component: "Section", heading: "4 観点の全部を満たすのは案A だけ", children: ["mx"] },
      {
        id: "mx",
        component: "Matrix",
        title: "案と観点",
        columns: ["案A", "案B", "案C"],
        rows: [
          { name: "画面の広さ", cells: ["ok", { status: "ng", note: "一覧が 140px 減" }, "ok"] },
          { name: "操作の整合", cells: ["ok", "ok", { status: "warn", note: "入力と競合" }] },
          { name: "スマホ幅", cells: ["ok", { status: "ng", note: "列が収まらない" }, { status: "warn", note: "2 件で満杯" }] },
          { name: "工数", cells: [{ status: "ok", note: "2 件" }, { status: "warn", note: "3 件" }, { status: "ng", note: "4 件" }] },
        ],
      },
      { id: "s3", component: "Section", heading: "案A を推奨する", children: ["op"] },
      {
        id: "op",
        component: "Options",
        title: "置き場所の採否",
        items: [
          { name: "案A 検索欄の下の札", verdict: "adopt", reason: "一覧の幅を保ち、スマホ幅でも折り返して収まる" },
          { name: "案B 左の列", verdict: "consider", reason: "条件の一覧性は高いが、一覧が 140px 狭くなる" },
          { name: "案C 検索欄の中", verdict: "reject", reason: "文字の入力と競合し、条件 2 件で欄が満杯になる" },
        ],
      },
    ],
  },
  plan: {
    components: [
      proposalRoot({ children: ["s1"] }),
      { id: "s1", component: "Section", heading: "案A は 4 観点の全部を満たす", children: ["p1", "cl"] },
      {
        id: "p1",
        component: "Paragraph",
        text: "案A は一覧の幅を変えず、条件が増えても折り返して収まる。案B は条件の一覧性が高いが、スマホ幅では列が収まらない。案C は文字の入力と条件の操作が同じ欄で競合する。",
      },
      {
        id: "cl",
        component: "Claims",
        items: [
          {
            claim: "条件は同時に 8 件までしか使われない",
            certainty: "inferred",
            basis: "今のタグの付与数の最大が 6 個である",
            howToVerify: "条件 12 件の見本を作成して折り返しを確認する",
          },
        ],
      },
    ],
    inserts: [
      {
        at: { kind: "lead" },
        component: "optionCompare",
        props: {
          number: "図",
          title: "絞り込みの置き場所の 3 案",
          options: [
            { name: "案A 検索欄の下の札", summary: "条件を札で並べ、札の ✕ で解除する", picture: "optA", recommended: true },
            { name: "案B 左の列", summary: "条件の一覧を左の列に常設する", picture: "optB" },
            { name: "案C 検索欄の中", summary: "条件を検索欄の中の語として入れる", picture: "optC" },
          ],
          criteria: [
            {
              name: "画面の広さ",
              values: [
                { status: "ok", text: "一覧の幅を保つ" },
                { status: "ng", text: "一覧が 140px 狭くなる" },
                { status: "ok", text: "一覧の幅を保つ" },
              ],
            },
            {
              name: "操作の整合",
              values: [
                { status: "ok", text: "今の札の操作と同じ" },
                { status: "ok", text: "設定画面の列と同じ" },
                { status: "warn", text: "文字の入力と競合する" },
              ],
            },
            {
              name: "スマホ幅",
              values: [
                { status: "ok", text: "折り返して収まる" },
                { status: "ng", text: "列が収まらない" },
                { status: "warn", text: "条件 2 件で満杯になる" },
              ],
            },
            { name: "工数", values: ["タスク 2 件", "タスク 3 件", "タスク 4 件"] },
          ],
        },
      },
    ],
  },
}

// ---- 調査 ----
const researchRoot = (extra) => ({
  id: "root",
  component: "Report",
  conclusion: [
    "書き出しが Markdown だけなのは、アプリなしで読める形を最優先にした 2025 年の決定による。",
    "PDF は検討されたが、表と数式の崩れを理由に見送られている。",
  ],
  checks: [],
  nextSteps: [{ name: "検証", draft: "表 20 件の見本を PDF に書き出して崩れを確認して。" }],
  closing: speech("所見の一覧から見てね。"),
  ...extra,
})
const researchQuote = {
  id: "q1",
  component: "Quote",
  text: "書き出しは、読める形のまま残ることを最優先にする。変換で崩れる形式は採用しない。",
  source: "docs/design/012-export.md:14",
}
const RESEARCH = {
  key: "research",
  name: "調査",
  question: "何が判明したか",
  action: "理解して、次の依頼を決める",
  lead: "所見の一覧（Claims の拡張）",
  request: "書き出しが Markdown だけなのはなぜだったか調べて（架空の依頼）",
  now: {
    components: [
      researchRoot({ figureNone: "no-shape", children: ["s1", "s2", "s3"] }),
      { id: "s1", component: "Section", heading: "決定は設計メモ 12 に残っている", children: ["d1", "q1"] },
      {
        id: "d1",
        component: "DescriptionList",
        items: [
          { term: "決定日", description: "2025 年 3 月 14 日" },
          { term: "出どころ", description: "`docs/design/012-export.md:14`" },
          { term: "優先したこと", description: "書き出したファイルを、アプリなしで読めること" },
        ],
      },
      researchQuote,
      { id: "s2", component: "Section", heading: "PDF は表と数式の崩れで見送られた", children: ["l1"] },
      {
        id: "l1",
        component: "ItemList",
        style: "bullet",
        items: [
          { text: "表の列幅が保たれず、8 列を超える表で字が重なった" },
          { text: "数式が画像になり、検索できなくなった" },
        ],
      },
      { id: "s3", component: "Section", heading: "確かめていないこと", children: ["cl"] },
      {
        id: "cl",
        component: "Claims",
        items: [
          {
            claim: "表の崩れは、2026 年の描画の更新で解消している",
            certainty: "inferred",
            basis: "更新の記録に列幅の修正がある",
            howToVerify: "表 20 件の見本を PDF に書き出して比較する",
          },
        ],
      },
    ],
  },
  plan: {
    components: [
      researchRoot({ children: ["s1"] }),
      { id: "s1", component: "Section", heading: "決定の原文", children: ["q1"] },
      researchQuote,
    ],
    inserts: [
      {
        at: { kind: "lead" },
        component: "findings",
        props: {
          number: "図",
          title: "3 つの問いの所見と出どころ",
          items: [
            {
              question: "なぜ書き出しは Markdown だけなのか",
              finding: "書き出したファイルをアプリなしで読めることを、最優先にした決定による",
              certainty: "confirmed",
              source: "`docs/design/012-export.md:14`（2025 年 3 月 14 日の決定）",
            },
            {
              question: "PDF は検討されたのか",
              finding: "検討され、表の列幅の崩れと数式の画像化を理由に見送られた",
              certainty: "confirmed",
              source: "`docs/design/012-export.md:31`",
            },
            {
              question: "その制約は現在も残るのか",
              finding: "表の崩れは、2026 年の描画の更新で解消した可能性がある",
              certainty: "inferred",
              source: "根拠: 更新の記録に列幅の修正がある。確認方法: 表 20 件の見本を PDF に書き出して比較する",
            },
          ],
        },
      },
    ],
  },
}

// ---- 計測 ----
const measureRoot = (extra) => ({
  id: "root",
  component: "Report",
  conclusion: [
    "起動時間は中央値 1.8 秒で、目標の 1.0 秒を 0.8 秒上回っている。",
    "時間の半分は、データベースを開く処理が占める。",
  ],
  keyFigures: [
    { value: "1.8 秒", label: "起動時間（中央値）", target: "1.0 秒", better: "down", targetGap: "+0.8 秒" },
    { value: "2.6 秒", label: "最も遅い回" },
    { value: "0.9 秒", label: "データベースを開く処理" },
  ],
  checks: [ok("起動の計測", "10 回", "node scripts/measure-launch.ts --runs 10")],
  figure: "fig",
  closing: speech("計測値の分布から見てね。"),
  ...extra,
})
const measureShare = {
  id: "fig",
  component: "Chart",
  chartKind: "share",
  title: "起動の 1.8 秒の半分はデータベースを開く処理が占める",
  labels: ["データベースを開く", "索引の読み込み", "最初の描画"],
  series: [{ name: "所要（秒）", values: [0.9, 0.5, 0.4] }],
  emphasis: ["データベースを開く"],
}
const measureClaims = [
  { id: "s2", component: "Section", heading: "件数が増えると延びる見込み", children: ["cl"] },
  {
    id: "cl",
    component: "Claims",
    items: [
      {
        claim: "ノートが 5 万件に増えると、データベースを開く処理は件数に比例して延びる",
        certainty: "inferred",
        basis: "1,000 件と 5,000 件の 2 点が比例していた",
        howToVerify: "5 万件の控えで同じ計測を実行する",
      },
    ],
  },
]
const MEASURE = {
  key: "measure",
  name: "計測",
  question: "どのくらいか",
  action: "基準と比較して、対応の要否を決める",
  lead: "計測値の分布（Samples・新設）＋ 計測条件の行（keyFigures の拡張）",
  request: "起動にどのくらい時間が掛かっているか計測して（架空の依頼）",
  now: {
    components: [
      measureRoot({ children: ["s1", "s2"] }),
      measureShare,
      { id: "s1", component: "Section", heading: "10 回の中央値で計測した", children: ["d1"] },
      {
        id: "d1",
        component: "DescriptionList",
        items: [
          { term: "回数", description: "10 回（中央値を採用）" },
          { term: "対象", description: "ノート 5,000 件の控え" },
          { term: "計測の手段", description: "`node scripts/measure-launch.ts --runs 10`" },
          { term: "範囲", description: "1.6〜2.6 秒" },
        ],
      },
      ...measureClaims,
    ],
  },
  plan: {
    components: [measureRoot({ children: ["s2"] }), measureShare, ...measureClaims],
    inserts: [
      {
        at: { kind: "after", selector: '[class*="report-stats"], [class*="key-figures"], [class*="report-stat-list"]' },
        tight: true,
        component: "conditions",
        props: { items: ["10 回", "ノート 5,000 件の控え", "`node scripts/measure-launch.ts --runs 10`", "12月5日 21:40"] },
      },
      {
        at: { kind: "lead" },
        component: "samples",
        props: {
          number: "図",
          title: "10 回の起動時間は 1.6〜2.6 秒に分布し、全部の回が目標を超えた",
          unit: "秒",
          axis: "起動時間（秒）",
          min: 0.5,
          max: 3,
          step: 0.5,
          values: [1.6, 1.7, 1.7, 1.8, 1.8, 1.8, 1.9, 2.0, 2.2, 2.6],
          target: { value: 1.0, label: "目標 1.0 秒" },
        },
      },
    ],
  },
}

// ---- 決定の記録 ----
const decisionRoot = (extra) => ({
  id: "root",
  component: "Report",
  task: { id: "T-320", name: "同期の衝突の扱いを設計する", outcome: "finished", genre: "decision" },
  conclusion: [
    "同期の衝突は、段落ごとに比較して新しい編集を採用し、古い編集を履歴に残す設計に決定した。",
    "設計メモ 21 を作成し、実装を 3 件のタスクに分割した。",
  ],
  checks: [ok("文書の検査", "4 段", "pnpm run check:docs")],
  notDone: [],
  closing: speech("決定の一覧から見てね。"),
  ...extra,
})
const decisionGraph = {
  id: "fig",
  component: "Graph",
  direction: "LR",
  title: "衝突は段落ごとに判定し、古い編集は履歴へ移る",
  source:
    "端末 A の編集 -> 同期サーバ: 送信\n端末 B の編集 -> 同期サーバ: 送信\n同期サーバ -> {同じ段落か?}: 比較\n{同じ段落か?} -> 両方を保存: いいえ\n{同じ段落か?} -> 新しい編集を採用: はい\n新しい編集を採用 -> 履歴: 古い編集を移動",
}
const DECISION = {
  key: "decision",
  name: "決定の記録",
  question: "何が決まったか",
  action: "決定の内容と決定者を確認する",
  lead: "決定の一覧（Decisions・新設）",
  request: "同期の衝突の扱いを設計して（架空の依頼）",
  now: {
    components: [
      decisionRoot({ figure: "fig", children: ["s1", "s2", "s3"] }),
      decisionGraph,
      { id: "s1", component: "Section", heading: "4 つの論点を決定した", children: ["t1"] },
      {
        id: "t1",
        component: "Table",
        title: "論点と決定",
        columns: ["論点", "決定", "理由"],
        rows: [
          ["衝突の単位", "段落ごと", "別の段落の編集を失わない"],
          ["勝敗の決定", "新しい編集を採用", "古い編集も履歴から戻せる"],
          ["通知の方法", "上部の帯で 1 回", "作業を止めない"],
          ["履歴の保存期間", "30 日間", "今の履歴と同じ値"],
        ],
      },
      { id: "s2", component: "Section", heading: "ノート単位と文字単位は不採用にした", children: ["op"] },
      {
        id: "op",
        component: "Options",
        title: "衝突の単位の採否",
        items: [
          { name: "段落ごと", verdict: "adopt", reason: "同時に編集した別の段落を両方残せる" },
          { name: "ノート単位", verdict: "reject", reason: "片方の編集が全部消える" },
          { name: "文字単位", verdict: "reject", reason: "実装の規模が約 3 倍になる" },
        ],
      },
      { id: "s3", component: "Section", heading: "実装は 3 件に分割した", children: ["l1"] },
      {
        id: "l1",
        component: "ItemList",
        style: "ordered",
        items: [
          { text: "T-321 段落の識別子を保存する" },
          { text: "T-322 衝突の判定を実装する" },
          { text: "T-323 履歴の画面に古い編集を出す" },
        ],
      },
    ],
  },
  plan: {
    components: [
      decisionRoot({ children: ["s2", "s3"] }),
      { id: "s2", component: "Section", heading: "衝突は段落ごとに判定する", children: ["fig"] },
      decisionGraph,
      { id: "s3", component: "Section", heading: "実装は 3 件に分割した", children: ["m1"] },
      { id: "m1", component: "Paragraph", text: "@@tasks@@" },
    ],
    inserts: [
      {
        at: { kind: "lead" },
        component: "decisions",
        props: {
          number: "図",
          title: "4 つの論点の決定と決定者",
          items: [
            {
              topic: "衝突の単位",
              decision: "段落ごとに比較する",
              by: "user",
              reason: "ノート単位では、同時に編集した別の段落が失われる",
              rejected: [
                { name: "ノート単位", reason: "片方の編集が全部消える" },
                { name: "文字単位", reason: "実装の規模が約 3 倍" },
              ],
            },
            {
              topic: "勝敗の決定",
              decision: "新しい編集を採用し、古い編集は履歴に残す",
              by: "user",
              reason: "どちらの編集も失われず、後から戻せる",
              rejected: [{ name: "毎回たずねる", reason: "同期のたびに操作が止まる" }],
            },
            {
              topic: "通知の方法",
              decision: "ノートの上部の帯で 1 回だけ通知する",
              by: "delegated",
              reason: "作業を止めずに、衝突があった事実だけを伝えられる",
            },
            {
              topic: "履歴の保存期間",
              decision: "30 日間",
              by: "writer",
              reason: "今の履歴の保存期間と同じ値に揃えた",
              rejected: [{ name: "無期限", reason: "保存の容量を見積もれていない" }],
            },
          ],
        },
      },
      {
        at: { kind: "marker", marker: "@@tasks@@" },
        component: "taskGraph",
        props: {
          number: "図",
          title: "実装の 3 件は直列に依存する",
          tasks: [
            { id: "T-321", title: "段落の識別子を保存する", meta: "難易度 中・ループ可", state: "ready" },
            { id: "T-322", title: "衝突の判定を実装する", meta: "難易度 高・ループ可", state: "blocked" },
            { id: "T-323", title: "履歴の画面に古い編集を出す", meta: "難易度 中・ループ可", state: "blocked" },
          ],
          edges: [
            ["T-321", "T-322"],
            ["T-322", "T-323"],
          ],
        },
      },
    ],
  },
}

// ---- タスクの登録 ----
const tasksRoot = (extra) => ({
  id: "root",
  component: "Report",
  conclusion: ["検索の改善を 5 件のタスクに登録した。", "すぐ着手できるのは T-331 と T-332 の 2 件である。"],
  checks: [ok("登録の確認", "5 件", "tw status")],
  nextSteps: [{ name: "着手", draft: "T-331 を進めて。" }],
  closing: speech("依存の図から見てね。"),
  ...extra,
})
const TASKS = {
  key: "tasks",
  name: "タスクの登録",
  question: "何を登録し、どれから着手できるか",
  action: "着手するタスクを選ぶ",
  lead: "タスクの依存図（TaskGraph・新設）",
  request: "検索の改善案をタスクに登録して（架空の依頼）",
  now: {
    components: [
      tasksRoot({ figure: "fig", children: ["s1"] }),
      {
        id: "fig",
        component: "Graph",
        direction: "LR",
        title: "着手できるのは依存の無い 2 件",
        source:
          "T-331 索引の再構築 -> T-333 絞り込みの札: 先に必要\nT-332 検索語の正規化 -> T-333 絞り込みの札: 先に必要\nT-332 検索語の正規化 -> T-334 検索の履歴: 先に必要\nT-333 絞り込みの札 -> T-335 条件の保存: 先に必要",
      },
      { id: "s1", component: "Section", heading: "5 件の難易度と状態", children: ["t1", "p1"] },
      {
        id: "t1",
        component: "Table",
        title: "登録したタスク",
        columns: ["ID", "題", "難易度", "状態"],
        rows: [
          ["T-331", "検索の索引を再構築する", "中", "着手可能"],
          ["T-332", "検索語の表記を正規化する", "低", "着手可能"],
          ["T-333", "絞り込みの札を追加する", "中", "依存の完了待ち"],
          ["T-334", "検索の履歴を表示する", "低", "依存の完了待ち"],
          ["T-335", "絞り込みの条件を保存する", "高", "保留"],
        ],
      },
      { id: "p1", component: "Paragraph", text: "T-335 は、条件の保存先（端末かアカウントか）の設計が決まるまで保留にした。" },
    ],
  },
  plan: {
    components: [
      tasksRoot({ children: ["s1"] }),
      { id: "s1", component: "Section", heading: "T-335 は設計の決定まで保留にした", children: ["p1"] },
      { id: "p1", component: "Paragraph", text: "条件の保存先（端末かアカウントか）が未決のため、T-335 だけは着手の対象から除外した。" },
    ],
    inserts: [
      {
        at: { kind: "lead" },
        component: "taskGraph",
        props: {
          number: "図",
          title: "登録した 5 件の依存と状態",
          tasks: [
            { id: "T-331", title: "検索の索引を再構築する", meta: "難易度 中・ループ可", state: "ready" },
            { id: "T-332", title: "検索語の表記を正規化する", meta: "難易度 低・ループ可", state: "ready" },
            { id: "T-333", title: "絞り込みの札を追加する", meta: "難易度 中・ループ可", state: "blocked" },
            { id: "T-334", title: "検索の履歴を表示する", meta: "難易度 低・ループ可", state: "blocked" },
            { id: "T-335", title: "絞り込みの条件を保存する", meta: "難易度 高・設計が必要", state: "hold" },
          ],
          edges: [
            ["T-331", "T-333"],
            ["T-332", "T-333"],
            ["T-332", "T-334"],
            ["T-333", "T-335"],
          ],
        },
      },
    ],
  },
}

// ---- 中断 ----
const haltRoot = (extra) => ({
  id: "root",
  component: "Report",
  task: { id: "T-340", name: "ノートの保存形式を新しい形式へ移行する", outcome: "stopped", genre: "work" },
  conclusion: [
    "保存形式の移行は、重複したキーが 12 件見つかったため途中で停止した。",
    "移行済みの 3,200 件は元に戻し、データは作業前と同じ状態である。",
  ],
  checks: [
    {
      status: "ng",
      label: "移行の検証",
      figure: "12 件が失敗",
      command: "node scripts/migrate.ts --verify",
      detail: "一意の制約で 12 件が拒否された",
      howToVerify: "",
    },
    ok("復元の確認", "3,200 件", "node scripts/migrate.ts --rollback --verify"),
  ],
  notDone: ["古い形式の読み込みの削除"],
  favor: "重複したキー 12 件の扱いを決めてください。決定後に移行を再開できます。",
  favorOptions: [
    { name: "新しい方を残す", draft: "重複は更新日の新しい方を残して移行を再開して。", result: "古い 12 件は履歴へ移す", recommended: true },
    { name: "両方残して番号を振る", draft: "重複は両方残し、キーに番号を振って移行を再開して。", result: "キーの形式が 12 件だけ変わる" },
    { name: "一覧を見てから決める", draft: "重複した 12 件の一覧を見せて。", result: "移行は停止のまま" },
  ],
  closing: speech("停止の状況から見てね。"),
  ...extra,
})
const haltTrace = [
  { id: "s1", component: "Section", heading: "重複したキーで移行が停止した", children: ["tr"] },
  {
    id: "tr",
    component: "Trace",
    items: [
      { title: "新しい形式の定義を追加", status: "ok", output: "定義の追加は成功", supplement: "中身は空のまま" },
      { title: "8,400 件の移行", status: "ng", output: "3,201 件目で UNIQUE constraint failed: notes.key", supplement: "重複したキーが 12 件ある" },
      { title: "移行後の検証", status: "notStarted" },
    ],
  },
]
const HALT = {
  key: "halt",
  name: "中断",
  question: "どこで停止し、何が必要か",
  action: "再開の条件を満たす",
  lead: "停止の状況（HaltPoint・新設）",
  request: "ノートの保存形式を新しい形式へ移行して（架空の依頼）",
  now: {
    components: [
      haltRoot({ figure: "fig", children: ["s1", "s2"] }),
      {
        id: "fig",
        component: "Compare",
        title: "移行は完了せず、データは作業前の状態に戻した",
        sides: [
          { kind: "points", heading: "狙い", points: ["全 8,400 件を新しい形式へ移行する", "古い形式の読み込みを削除する"] },
          { kind: "points", heading: "今", points: ["移行は 0 件（3,200 件を元に戻した）", "新しい形式の定義だけを残した"] },
        ],
      },
      ...haltTrace,
      { id: "s2", component: "Section", heading: "データは作業前の状態に戻した", children: ["cp"] },
      {
        id: "cp",
        component: "Compare",
        title: "残したものと戻したもの",
        sides: [
          { kind: "points", heading: "残したもの", points: ["新しい形式の定義（中身は空）", "重複した 12 件の一覧 tmp/duplicates.csv"] },
          { kind: "points", heading: "戻したもの", points: ["移行済みの 3,200 件", "移行用に作成した一時の索引"] },
        ],
      },
    ],
  },
  plan: {
    components: [haltRoot({ children: ["s1"] }), ...haltTrace],
    inserts: [
      {
        at: { kind: "lead" },
        component: "haltPoint",
        props: {
          stoppedAt: "フェーズ 3/4「データの移行」の 3,201 件目",
          cause: "重複したキーが 12 件あり、一意の制約で移行が拒否された",
          evidence: "`logs/migrate.log:412` UNIQUE constraint failed: notes.key",
          kept: ["新しい形式の定義（中身は空）", "重複した 12 件の一覧 `tmp/duplicates.csv`"],
          reverted: ["移行済みの 3,200 件（検証で一致を確認）", "移行用に作成した一時の索引"],
          needs: "重複した 12 件の扱いの決定（下のお願いの 3 案から選択）",
        },
      },
    ],
  },
}

// ---- 短い答え ----
const ANSWER = {
  key: "answer",
  name: "短い答え",
  question: "（一言で答えられる問い）",
  action: "そのまま次へ進む",
  lead: "置かない（結論と根拠の 1 組だけ）",
  request: "タグは 1 つのノートに何個まで付けられる?（架空の依頼）",
  now: {
    components: [
      {
        id: "root",
        component: "Report",
        conclusion: ["1 つのノートに付けられるタグは 20 個までである。"],
        checks: [],
        figureNone: "short-answer",
        children: ["s1"],
        closing: speech("上限の定義の場所も添えたよ。"),
      },
      { id: "s1", component: "Section", children: ["d1"] },
      {
        id: "d1",
        component: "DescriptionList",
        items: [
          { term: "上限の定義", description: "`src/tag/limit.ts:4` の `MAX_TAGS = 20`" },
          { term: "超えたとき", description: "21 個目は保存時にエラーになり、ノートは保存されない" },
        ],
      },
    ],
  },
}

// ---- 複合（診断＋提案） ----
const MIXED = {
  key: "mixed",
  name: "複合（診断＋提案）",
  question: "なぜ起きたか、どの対策を選ぶか",
  action: "原因に納得して、対策を 1 つ選ぶ",
  lead: "原因の連鎖を主役に置き、選択肢の比較をセクションに置く",
  request: "ノートの一覧の表示が遅い原因を調べて、対策を提案して（架空の依頼）",
  plan: {
    components: [
      {
        id: "root",
        component: "Report",
        conclusion: [
          "一覧の表示が遅いのは、全ノートの本文を毎回読み込んでいるためだった。",
          "対策は 3 案あり、案A（題だけ先に読む）を推奨する。",
        ],
        checks: [ok("一覧の表示の計測", "10 回", "node scripts/measure-list.ts --runs 10")],
        children: ["s1"],
        favor: "対策を 1 つ選んでください。",
        favorOptions: [
          { name: "案A 題だけ先に読む", draft: "案A（題だけ先に読む）で進めて。", result: "タスクを 1 件登録して着手する", recommended: true },
          { name: "案B 見える分だけ読む", draft: "案B（見える分だけ読む）で進めて。", result: "タスクを 3 件登録する" },
          { name: "案C 索引を別に持つ", draft: "案C（索引を別に持つ）で進めて。", result: "設計のタスクを先に登録する" },
        ],
        closing: speech("原因の連鎖から見てね。"),
      },
      { id: "s1", component: "Section", heading: "対策は 3 案ある", children: ["m1"] },
      { id: "m1", component: "Paragraph", text: "@@options@@" },
    ],
    inserts: [
      {
        at: { kind: "lead" },
        component: "causeChain",
        props: {
          number: "図",
          title: "症状から根本の原因までの連鎖",
          symptom: {
            text: "ノートが 5,000 件を超えると、一覧の表示に 3 秒以上かかる",
            evidence: "計測 10 回の中央値は 3.4 秒（1,000 件では 0.7 秒）",
          },
          links: [
            {
              text: "一覧の表示のたびに、全ノートの本文を読み込んでいる",
              evidence: "`src/list/load.ts:22` が本文つきで全件を取得する",
              certainty: "confirmed",
            },
            {
              text: "一覧に必要なのは題と更新日だけで、本文は使っていない",
              evidence: "`src/list/row.tsx` が読むのは `title` と `updatedAt` の 2 つ",
              certainty: "confirmed",
            },
          ],
          ruledOut: [{ hypothesis: "描画の遅さ", reason: "描画は 0.2 秒で、件数によらず一定" }],
        },
      },
      {
        at: { kind: "marker", marker: "@@options@@" },
        component: "optionCompare",
        props: {
          number: "図",
          title: "対策の 3 案",
          options: [
            { name: "案A 題だけ先に読む", summary: "一覧は題と更新日だけを取得する", recommended: true },
            { name: "案B 見える分だけ読む", summary: "画面に見える行だけを順に取得する" },
            { name: "案C 索引を別に持つ", summary: "一覧用の索引を本体と別に保存する" },
          ],
          criteria: [
            { name: "見込みの効果", values: ["3.4 秒 → 約 0.5 秒", "3.4 秒 → 約 0.3 秒", "3.4 秒 → 約 0.2 秒"] },
            { name: "工数", values: ["タスク 1 件", "タスク 3 件", "タスク 5 件"] },
            {
              name: "リスク",
              values: [
                { status: "ok", text: "取得する項目が減るだけ" },
                { status: "warn", text: "スクロールの挙動が変わる" },
                { status: "ng", text: "索引と本体の不整合が起こり得る" },
              ],
            },
          ],
        },
      },
    ],
  },
}

export const PATTERNS = [CHANGE, DIAGNOSIS, PROPOSAL, RESEARCH, MEASURE, DECISION, TASKS, HALT, ANSWER, MIXED]

// ---- 架空のアプリの画面（見本の中の画像に使う） ----
const ROWS = [
  ["議事録 12月の定例会議", "会議・12月3日 更新"],
  ["議事録 設計の検討会", "設計・12月1日 更新"],
  ["議事録 採用の面談", "会議・11月28日 更新"],
  ["議事録 四半期の計画", "会議・11月20日 更新"],
  ["議事録 障害の検証", "設計・11月12日 更新"],
]
const chip = (text, extra = "") => `<span class="chip ${extra}">${text}</span>`
const CHIPS = `${chip("タグ: 会議 ✕")}${chip("期間: 今月 ✕")}${chip("＋ 条件", "add")}`

/** 架空の画面の名前と、その画面を作る引数。 */
export const SCREENS = {
  before: { count: "18 件", rows: 5 },
  after: { count: "6 件", rows: 3, chips: CHIPS },
  optA: { count: "6 件", rows: 3, chips: CHIPS },
  optB: { count: "6 件", rows: 3, sidebar: true },
  optC: { count: "6 件", rows: 3, tokens: true },
  "s-empty": { count: "0 件", rows: 0, chips: `${chip("タグ: 日報 ✕")}${chip("期間: 今月 ✕")}${chip("＋ 条件", "add")}` },
  "s-many": {
    count: "2 件",
    rows: 2,
    chips: `${["タグ: 会議", "タグ: 設計", "タグ: 日報", "タグ: 採用", "期間: 今月", "更新者: 自分", "添付: あり", "共有: なし"].map((t) => chip(`${t} ✕`)).join("")}${chip("＋ 条件", "add")}`,
  },
  "s-long": { count: "4 件", rows: 3, chips: `${chip("タグ: 四半期の計画と振り返りの記録 ✕")}${chip("期間: 今月 ✕")}${chip("＋ 条件", "add")}` },
  "s-focus": { count: "6 件", rows: 3, chips: `${chip("タグ: 会議 ✕", "focus")}${chip("期間: 今月 ✕")}${chip("＋ 条件", "add")}` },
  "s-phone": { count: "6 件", rows: 3, chips: CHIPS, phone: true },
}

/** 架空の画面の HTML。640×400 で撮る。 */
export function screenHtml(spec) {
  const rows = ROWS.slice(0, spec.rows)
    .map(([title, sub]) => `<li><b>${title}</b><span>${sub}</span></li>`)
    .join("")
  const list = spec.rows === 0 ? '<div class="empty">条件に合うノートはありません</div>' : `<ul>${rows}</ul>`
  const sidebar =
    spec.sidebar === true
      ? "<aside><h4>タグ</h4><label>☑ 会議</label><label>☐ 設計</label><label>☐ 日報</label><h4 style='margin-top:10px'>期間</h4><label>◉ 今月</label><label>○ 今年</label></aside>"
      : ""
  const search =
    spec.tokens === true
      ? '<div class="search"><span class="token">会議</span><span class="token">今月</span>議事録</div>'
      : '<div class="search">議事録</div>'
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}
    body{margin:0;width:640px;height:400px;font:13px/1.5 -apple-system,"Hiragino Sans",sans-serif;background:#dedad0;color:#2a2733;overflow:hidden}
    .win{width:100%;height:100%;background:#fbfaf7;display:flex;flex-direction:column}
    .phone .win{width:250px;margin:0 auto;border-inline:1px solid #cfc9bb}
    header{display:flex;gap:12px;align-items:center;padding:10px 14px;border-bottom:1px solid #e3ded2}
    header b{font-size:14px;white-space:nowrap}
    .phone header b{display:none}
    .search{flex:1;display:flex;gap:6px;align-items:center;padding:5px 10px;border:1px solid #cfc9bb;border-radius:8px;background:#fff;min-width:0;white-space:nowrap;overflow:hidden}
    .count{color:#8a8578;font-size:12px;white-space:nowrap}
    .chips{display:flex;flex-wrap:wrap;gap:6px;padding:8px 14px;border-bottom:1px solid #e3ded2;background:#f6f3ec}
    .chip{padding:2px 9px;border-radius:999px;background:#2f6fde;color:#fff;font-size:12px;white-space:nowrap;max-width:180px;overflow:hidden;text-overflow:ellipsis}
    .chip.add{background:none;color:#2f6fde;border:1px dashed #2f6fde}
    .chip.focus{outline:3px solid #f0a020;outline-offset:2px}
    .token{padding:1px 7px;border-radius:5px;background:#dfe9fb;color:#1f4fa8;font-size:12px}
    main{flex:1;display:flex;min-height:0}
    aside{width:140px;padding:10px 12px;border-right:1px solid #e3ded2;background:#f6f3ec;font-size:12px}
    aside h4{margin:0 0 4px;font-size:12px;color:#8a8578}
    aside label{display:block}
    ul{list-style:none;margin:0;padding:0;flex:1}
    li{padding:8px 14px;border-bottom:1px solid #eeeae0}
    li b{display:block;font-size:13px}
    li span{color:#8a8578;font-size:12px}
    .empty{flex:1;display:grid;place-items:center;color:#8a8578}
  </style></head><body class="${spec.phone === true ? "phone" : ""}"><div class="win">
    <header><b>しおりノート</b>${search}<span class="count">${spec.count}</span></header>
    ${spec.chips === undefined ? "" : `<div class="chips">${spec.chips}</div>`}
    <main>${sidebar}${list}</main>
  </div></body></html>`
}
