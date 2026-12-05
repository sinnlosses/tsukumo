// 休止の目覚まし。止める場合に当たらなくなった時刻から休止までの時間が過ぎたら1回鳴らす。
// 時刻が来た瞬間には駆動から何も届かないので、サーバの時計で休止を起こすきっかけになる。

export type HibernationAlarm = {
  /**
   * 畳んだあとの姿が止める場合に当たるか（`holdsAwake`）を渡す。
   * 当たらなくなった最初の時刻から数え、当たらないままの `observe` では数え直さない。当たれば止める。
   */
  readonly observe: (holds: boolean) => void
  readonly cancel: () => void
}

type AlarmPhase =
  | { readonly kind: "held" }
  | { readonly kind: "counting"; readonly timer: ReturnType<typeof setTimeout> }
  | { readonly kind: "rung" }

export function createHibernationAlarm(options: {
  readonly now: () => number
  readonly afterMs: number
  readonly ring: () => void
}): HibernationAlarm {
  let phase: AlarmPhase = { kind: "held" }

  // タイマーは時計より少し早く発火することがあるので、発火したら時計を読み直し、届いていなければ残りの分だけ立て直す。
  const arm = (dueAt: number): void => {
    phase = {
      kind: "counting",
      timer: setTimeout(
        () => {
          if (options.now() < dueAt) {
            arm(dueAt)
            return
          }
          phase = { kind: "rung" }
          options.ring()
        },
        Math.max(0, dueAt - options.now()),
      ),
    }
  }

  const stop = (): void => {
    if (phase.kind === "counting") {
      clearTimeout(phase.timer)
    }
    phase = { kind: "held" }
  }

  return {
    observe: (holds) => {
      if (holds) {
        stop()
        return
      }
      if (phase.kind === "held") {
        arm(options.now() + options.afterMs)
      }
    },
    cancel: stop,
  }
}
