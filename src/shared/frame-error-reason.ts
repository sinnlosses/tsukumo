// コマンドを断るときの定型文の表。ほかのファイルを読まない。

/**
 * コマンドを受け付けられなかったときの理由。定型文だけを並べ、依頼の文面や届いた値を混ぜない。
 * 返るのは手続きの応答のエラー（`COMMAND_ERRORS` の `REFUSED`）で、画面は同じ文言を操作子を塞ぐときの説明にも使う。
 */
export const FRAME_ERROR_REASON = {
  sessionSlotVacant: "指した番号のセッションが無い",
  sessionRestorationVacant: "指した番号に、記録から戻せなかったセッションの行が無い",
  sessionAddCwdUnlisted: "セッションを加えられるのは、一覧に加えたプロジェクトの作業ツリーだけ",
  sessionAddWorktreeBusy: "作業ツリーを作っているか消している最中は、セッションを加えられない",
  sessionAddFailed: "セッションを起こせなかった",
  serverRestarting: "サーバを起こし直している最中は、セッションを加えたり閉じたりできない",
  unresolvedAnswer: "解決済み、または知らない答え待ち",
  driverFailed: "セッションドライバが受け付けなかった",
  sessionEnded: "会話が終了している",
  characterEditFailed: "キャラクターの見た目を変えられなかった",
  characterCreateFailed: "キャラクターを作れなかった",
  characterDeleteFailed: "キャラクターを消せなかった",
  characterListRefreshFailed: "キャラクターの一覧を読み直せなかった",
  characterGenerationFailed: "立ち絵から生成できなかった",
  itemEditFailed: "アイテムを変えられなかった",
  sessionDefaultFailed: "新しいセッションの既定を覚えられなかった",
  backgroundModelsFailed: "裏方のモデルを覚えられなかった",
  speakingPaceFailed: "話しかける間合いを覚えられなかった",
  gearPreferenceFailed: "見た目と演出の設定を覚えられなかった",
  switchDuringTurn:
    "ターン進行中か委譲中はキャラクターを切り替えられない（中断するか委譲を止めると切り替えられる）",
  sessionSwitchDuringTurn:
    "ターン進行中か委譲中はセッションを切り替えられない（中断するか委譲を止めると切り替えられる）",
  sessionOccupied: "別のウィンドウで使用中のセッションには切り替えられない",
  sessionPinUnlisted: "最初の依頼が終わると挿せる",
  sessionPinFull: "ピンは5件まで。どれかを外すと挿せる",
  sessionTitleInvalid: "題は改行の無い24字まで（空にはできない）",
  sessionTitleUnlisted: "一覧に無いセッションには題を付けられない",
  sessionTitleBusy:
    "ターン進行中か委譲中、または別のウィンドウで使用中は題を付け直せない（終わると付け直せる）",
  sessionTitleWriteFailed: "題を書き込めなかった",
  chatModeSwitchDuringTurn:
    "ターン進行中か委譲中は仕事と雑談を切り替えられない（中断するか委譲を止めると切り替えられる）",
  nudgeDuringTurn: "ターン進行中は話しかけてもらえない（返事を待つ）",
  taskRequestDuringTurn: "ターン進行中は頼めない（終わってから押す）",
  nudgeOutsideChat: "話しかけてもらえるのは雑談モードのときだけ",
  forgetRememberedLineFailed: "覚えたことを消せなかった",
  forgetRememberedLineOutsideChat: "覚えたことを消せるのは雑談モードのときだけ",
  usageProposalDismissFailed: "提案を見送れなかった",
  usageProposalAdoptFailed: "提案を記録できなかった",
  usageReviewRunning:
    "見直しか提案の実行が走っている最中は、ほかを始められない（終わるか止めると頼める）",
  usageProposalNotFound: "その提案が見つからない（見直しをやり直すと出てくる）",
  usageProposalSelfOnly: "「自分でやった」の提案は頼む中身が無いので、実行しない",
  usageReviewInterruptFailed: "見直しを止められなかった",
  openFileFailed: "ファイルを開けなかった",
  noticeViewFailed: "タブに知らせを出せなかった",
  reportExportNotFinal:
    "書き出せるのは、閉じたやり取りの最終レポートだけ（草稿・中間レポート・雑談は書き出せない）",
  reportExportTooLarge: "書き出す文書が大きすぎる",
  reportExportWriteFailed: "保存先に書き込めなかった",
  reportExportOpenFailed: "書き出したファイルを開けなかった",
  figureExportNotPng: "図を PNG にできなかった",
  reportArchiveRemoveFailed: "保存したレポートを消せなかった",
  userPlainWordInvalid:
    "読みにくい語にできるのは、空白と改行を含まない20字以下の語だけ（記号だけの語と、かな・英数の1字は断る）",
  userPlainWordLimit: "読みにくい語の数が上限に達した（登録済みの語を外すと空く）",
  userPlainWordWriteFailed: "読みにくい語を保存先に書き込めなかった",
  achievementReflectionWriting:
    "いま日記を書いている最中は、ほかの日を振り返れない（書き終わると頼める）",
  achievementReflectionUnavailable: "その日の成果が読めない、または振り返る成果が無い",
  welcomeGreetingNotShown: "いま出している迎えの挨拶から組める文ではない",
  taskIntakeWorkplaceUnlisted: "受付の作業先の候補に無い",
  taskIntakeNotFailed: "失敗した依頼でない",
} as const

/** ピンを挿せない理由（`SessionPinRefusal`）ごとの文。 */
export const SESSION_PIN_REFUSAL_REASON = {
  unlisted: FRAME_ERROR_REASON.sessionPinUnlisted,
  full: FRAME_ERROR_REASON.sessionPinFull,
} as const
