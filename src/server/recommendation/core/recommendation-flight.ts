// 走っている推薦の問い合わせを鍵ごとに束ねる。
// サーバは1つで全セッションを持つので、1つを全セッションで分ければ、同じ鍵の問い合わせは同時に1本になる。

import type { RecommendationCard } from "../../../shared/recommendation/recommendation-card.ts"

/** 問い合わせ1回。札が得られなければ（失敗・中断）undefined で、reject しない。 */
type RecommendationRun = (signal: AbortSignal) => Promise<readonly RecommendationCard[] | undefined>

/**
 * 同じ鍵の問い合わせが走っていればその結果を待ち、無ければ `run` をその場で起こす。
 * `signal` はこの待ち手が要らなくなった合図。`run` へ渡す中断は、待ち手が全員要らなくなったときだけ掛かる。
 */
export type RecommendationFlight = (
  key: string,
  signal: AbortSignal,
  run: RecommendationRun,
) => Promise<readonly RecommendationCard[] | undefined>

type Flight = {
  readonly outcome: Promise<readonly RecommendationCard[] | undefined>
  readonly board: (signal: AbortSignal) => void
}

export function createRecommendationFlight(): RecommendationFlight {
  const flights = new Map<string, Flight>()

  const takeOff = (key: string, run: RecommendationRun): Flight => {
    const controller = new AbortController()
    const waiting = new Set<AbortSignal>()
    const forget = (): void => {
      if (flights.get(key) === flight) {
        flights.delete(key)
      }
    }
    const flight: Flight = {
      outcome: run(controller.signal).finally(forget),
      board: (signal) => {
        waiting.add(signal)
        signal.addEventListener(
          "abort",
          () => {
            waiting.delete(signal)
            if (waiting.size === 0) {
              forget()
              controller.abort()
            }
          },
          { once: true },
        )
      },
    }
    flights.set(key, flight)
    return flight
  }

  return (key, signal, run) => {
    const flight = flights.get(key) ?? takeOff(key, run)
    flight.board(signal)
    return flight.outcome
  }
}
