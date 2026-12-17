import { useCallback, useEffect, useRef, useState } from 'react'
import { setClosedEyes, setNeedLooks, showMeatMouth, showWashGear, showYellMouth } from './cubTraits'
import { playSlurp } from './crunchAudio'
import { playRoar } from './roarAudio'
import { playLevelSound } from './levelAudio'
import { playSplash } from './splashAudio'
import { startLullaby, stopLullaby } from './sleepAudio'
import { startSnore, stopSnore } from './snoreAudio'
import {
  applyAbsence,
  applyCare,
  applyPet,
  applyReward,
  barIsFull,
  clampNeed,
  decaySave,
  isNeedy,
  levelProgress,
  playEnergyCost,
  regenEnergy,
  spellitaireBest,
  spellitaireTotal,
  withSpellitaireBest,
  withWeekScore,
} from './progress'
import type { SpellitaireKey } from './solitaire/keys'
import { BONUS_COIN_AMOUNTS, DAILY_TASKS, bonusReady, dailyView, extraReady, type BonusTrait, type DailyGame } from './dailyTasks'
import { DRINKS, type DrinkId } from './drinks'
import { submitLeaderboardScore, type LeaderboardGame } from './leaderboard'
import { offerLeaderboardReplay } from './replay/leaderboardClips'
import { replayRun } from './replay/recorder'
import { loadChallenges, markNoticesSeen, submitChallengeScore, type ChallengeList } from './challenges'
import { readSave, writeSave } from './storage'
import { reconcileCloudSave, scheduleCloudSave, flushCloudSave, flushCloudSaveNow, cloudBaseVisit, signInAccount, signOutAccount, signUpAccount, takeAdoptedSave, lockedCubCash, noteLockedCash, noteEarnedCash, ethFromUser, usernameFromUser, loadDisplayedUsername, loadUsernameChangedAt, updateAccountSettings, normalizeEthAddress, ethAddressError } from './account'
import { setTreeLit, treeLit } from './christmas'
import { stopChristmasBgm } from './christmasBgm'
import { pumpkinLit, setPumpkinLit } from './halloween'
import { stopHalloweenBgm } from './halloweenBgm'
import { badgeProgress, earnedBadges, hasProfileCard, type BadgeId } from './profileArt'
import { isDemo } from './demo'
import { countDemo } from './demoStats'
import { supabase } from './supabase'
import { nftPrice } from './nftPrices'
import { addDailyScore, applyWallet, buyDrinkOnServer, claimDailyTask, getCubPower, grantGameCoins, payoutGap, payoutParts, purchaseTraitOnServer, redeemNftOnServer, rollDailyBonus as rollServerBonus, rollDailyExtra, settleWeeklyPrize, touchDailyBoard, walletActive, type GameCoinSource, type WalletPatch } from './wallet'
import {
  addBonusHundredths,
  noteActiveGames,
  powerNoticesFor,
  readPowerSeen,
  writePowerSeen,
  type CubPower,
  type PowerNotice,
} from './cubPower'
import { isTraitUnlocked, sanitizeOwnedOutfits, traitKey, traitPrice, traitXpBonus } from './traitShop'
import type { CareAction, CubOutfits, CubPose, CubSave, NeedKey, SpecialCharacterId } from './types'
import type { TraitCategory } from './cubTraits'
import type { CharacterAge } from './homeScene'

const POSE_MS: Record<Exclude<CareAction, 'sleep'>, number> = {
  feed: 1700,
  clean: 1700,
}

const POSE_FOR: Record<Exclude<CareAction, 'sleep'>, CubPose> = {
  feed: 'eat',
  clean: 'wash',
}

const LEVEL_UP_MS = 1500
const XP_FILL_MS = 450
/** Wait after a run for its save and score to reach the server before reading Cub Power again. */
const POWER_REFRESH_MS = 2500
/** How often open challenges are reloaded while the game is on screen, for the other player's moves. */
const CHALLENGE_REFRESH_MS = 60_000

/** Whole bonus XP and Cub Cash Cub Power added since the current run started. */
export type RunBonus = { xp: number; coins: number }

export function useCub() {
  const [save, setSave] = useState<CubSave | null>(null)
  const saveRef = useRef<CubSave | null>(null)
  const [pose, setPose] = useState<CubPose>('idle')
  const [toast, setToast] = useState<string | null>(null)
  const [levelUp, setLevelUp] = useState<number | null>(null)
  const [presentedXp, setPresentedXp] = useState(0)
  const [busy, setBusy] = useState(false)
  const [asleep, setAsleep] = useState(false)
  const [accountName, setAccountName] = useState<string | null>(null)
  const [accountEth, setAccountEth] = useState<string | null>(null)
  const [usernameChangedAt, setUsernameChangedAt] = useState<string | null>(null)
  const [earnedBadge, setEarnedBadge] = useState<BadgeId | null>(null)
  /** A new best that earned no badge, shown with the next badge it is working towards. */
  const [bestProgress, setBestProgress] = useState<{ game: DailyGame; best: number } | null>(null)
  const [demoScore, setDemoScore] = useState<{ game: DailyGame; score: number } | null>(null)
  const [cubPower, setCubPower] = useState<CubPower | null>(null)
  const [powerNewGame, setPowerNewGame] = useState(false)
  const [powerNotices, setPowerNotices] = useState<PowerNotice[]>([])
  const [runBonus, setRunBonus] = useState<RunBonus>({ xp: 0, coins: 0 })
  /** This player's challenges and unseen challenge news, from the server. Null until loaded or when signed out. */
  const [challenges, setChallenges] = useState<ChallengeList | null>(null)
  const challengesRef = useRef<ChallengeList | null>(null)
  challengesRef.current = challenges
  const cubPowerRef = useRef<CubPower | null>(null)
  /** Expected leftover bonus hundredths, ahead of payouts still on their way to the server. */
  const coinRemainderRef = useRef(0)
  const serverRemainderRef = useRef<number | null>(null)
  const pendingPayouts = useRef(0)
  const powerTimer = useRef<number | null>(null)
  const accountNameRef = useRef<string | null>(null)
  accountNameRef.current = accountName
  const pendingBadges = useRef<Partial<Record<DailyGame, BadgeId>>>({})
  /** New bests that earned no badge, waiting to show how close the next badge is. */
  const pendingBests = useRef<Partial<Record<DailyGame, number>>>({})
  const busyRef = useRef(false)
  const asleepRef = useRef(false)
  const poseTimer = useRef<number | null>(null)
  const presentedXpRef = useRef(0)
  const levelUiVisibleRef = useRef(false)
  const revealBusyRef = useRef(false)
  const revealGenRef = useRef(0)
  const cloudSettled = useRef(false)
  const cashQueue = useRef(Promise.resolve())
  /** Whether this cub is the demo cub, fixed when it opens so its saves never switch slots. */
  const demoCub = useRef(isDemo()).current

  const commit = useCallback((next: CubSave) => {
    // The demo spends its own coins on this phone. A server balance never applies to it.
    const locked = demoCub ? null : lockedCubCash()
    const safe = locked == null ? next : { ...next, cubCash: locked }
    const wasPumpkinLit = pumpkinLit()
    if (safe.halloween) setPumpkinLit(true)
    else if (wasPumpkinLit) {
      setPumpkinLit(false)
      stopHalloweenBgm()
    }
    const wasTreeLit = treeLit()
    if (safe.christmas) setTreeLit(true)
    else if (wasTreeLit) {
      setTreeLit(false)
      stopChristmasBgm()
    }
    saveRef.current = safe
    setNeedLooks(safe.energy, safe.hunger, safe.cleanliness)
    setSave(safe)
    writeSave(safe, demoCub)
    if (!demoCub) scheduleCloudSave(safe)
  }, [])

  const collectWeeklyPrize = useCallback((patch?: WalletPatch | null) => {
    if (demoCub) return
    const apply = (next: WalletPatch | null | undefined) => {
      const latest = saveRef.current
      if (!next?.granted || !latest) return
      commit(applyWallet(latest, { cubCash: noteEarnedCash(next.cubCash) }))
    }
    if (patch !== undefined) {
      apply(patch)
      return
    }
    void settleWeeklyPrize().then((result) => apply(result))
  }, [commit])

  /** Reads Cub Power from the server, which also counts as today's login. */
  const refreshCubPower = useCallback(async () => {
    const name = accountNameRef.current
    if (demoCub || !name) return null
    const power = await getCubPower()
    if (!power || accountNameRef.current !== name) return null
    cubPowerRef.current = power
    if (pendingPayouts.current === 0) coinRemainderRef.current = power.coinBonusHundredths
    setCubPower(power)
    if (noteActiveGames(name, power.activeGames)) setPowerNewGame(true)
    const news = powerNoticesFor(power, readPowerSeen(name))
    writePowerSeen(name, news.seen)
    if (news.notices.length > 0) setPowerNotices((queue) => [...queue, ...news.notices])
    return power
  }, [])

  /** After a run or purchase: upload the save (its XP sets the level), then read Cub Power again. */
  const schedulePowerRefresh = useCallback(() => {
    if (demoCub) return
    if (powerTimer.current !== null) window.clearTimeout(powerTimer.current)
    powerTimer.current = window.setTimeout(() => {
      powerTimer.current = null
      const latest = saveRef.current
      void (latest ? flushCloudSaveNow(latest) : Promise.resolve()).then(() => refreshCubPower())
    }, POWER_REFRESH_MS)
  }, [refreshCubPower])

  const dismissPowerNewGame = useCallback(() => setPowerNewGame(false), [])
  const dismissPowerNotice = useCallback(() => setPowerNotices((queue) => queue.slice(1)), [])

  useEffect(() => {
    if (demoCub || !accountName) {
      cubPowerRef.current = null
      setCubPower(null)
      setPowerNotices([])
      return
    }
    void refreshCubPower()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshCubPower()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [accountName, refreshCubPower])

  /** Puts a balance the server has just reported on screen, unless game coins are still on their way. */
  const applyServerCash = useCallback((cash: number | null) => {
    const latest = saveRef.current
    if (cash === null || demoCub || !latest || pendingPayouts.current > 0) return
    noteLockedCash(cash)
    commit(applyWallet(latest, { cubCash: cash }))
  }, [commit])

  /** Loads challenges. The server settles any that are overdue first, so this is also what pays them out. */
  const refreshChallenges = useCallback(async () => {
    const name = accountNameRef.current
    if (demoCub || !name) return null
    try {
      const list = await loadChallenges()
      if (accountNameRef.current !== name) return null
      setChallenges(list)
      applyServerCash(list.cubCash)
      return list
    } catch {
      return null
    }
  }, [applyServerCash])

  const dismissChallengeNotices = useCallback((ids: number[]) => {
    if (ids.length === 0) return
    setChallenges((list) => (list ? { ...list, notices: list.notices.filter((notice) => !ids.includes(notice.id)) } : list))
    void markNoticesSeen(ids).catch(() => undefined)
  }, [])

  useEffect(() => {
    if (demoCub || !accountName) {
      setChallenges(null)
      return
    }
    void refreshChallenges()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshChallenges()
    }
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshChallenges()
    }, CHALLENGE_REFRESH_MS)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(id)
    }
  }, [accountName, refreshChallenges])

  const tuckIn = useCallback(() => {
    const current = saveRef.current
    if (!current || current.asleep || barIsFull(current.energy)) return
    commit({ ...current, asleep: true, lastVisit: Date.now() })
    flushCloudSave()
  }, [commit])

  const setPresented = useCallback((xp: number) => {
    presentedXpRef.current = xp
    setPresentedXp(xp)
  }, [])

  const runReveal = useCallback(async () => {
    if (revealBusyRef.current) return
    if (!levelUiVisibleRef.current) return
    const target = saveRef.current?.xp ?? 0
    if (presentedXpRef.current >= target) return

    revealBusyRef.current = true
    const gen = ++revealGenRef.current

    const cancelled = () => gen !== revealGenRef.current || !levelUiVisibleRef.current

    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, ms)
      })

    const animateTo = (to: number, ms: number) =>
      new Promise<void>((resolve) => {
        const from = presentedXpRef.current
        if (from === to || ms <= 0) {
          setPresented(to)
          resolve()
          return
        }
        const t0 = performance.now()
        const step = (now: number) => {
          if (cancelled()) {
            resolve()
            return
          }
          const t = Math.min(1, (now - t0) / ms)
          const eased = t * (2 - t)
          setPresented(Math.round(from + (to - from) * eased))
          if (t < 1) {
            requestAnimationFrame(step)
            return
          }
          setPresented(to)
          resolve()
        }
        requestAnimationFrame(step)
      })

    try {
      while (!cancelled()) {
        const goal = saveRef.current?.xp ?? 0
        const cur = presentedXpRef.current
        if (cur >= goal) break

        const { level, into, next } = levelProgress(cur)
        const toLevelUp = next - into
        const room = goal - cur

        if (room >= toLevelUp && level < 99) {
          await animateTo(cur + toLevelUp, XP_FILL_MS)
          if (cancelled()) break
          playLevelSound()
          setLevelUp(level + 1)
          await sleep(LEVEL_UP_MS)
          if (gen !== revealGenRef.current) break
          setLevelUp(null)
        } else {
          await animateTo(goal, XP_FILL_MS)
        }
      }
    } finally {
      if (gen === revealGenRef.current) revealBusyRef.current = false
    }
  }, [setPresented])

  const noteLevel = useCallback(() => {
    if (!levelUiVisibleRef.current) return
    void runReveal()
  }, [runReveal])

  const setLevelUiVisible = useCallback(
    (visible: boolean) => {
      levelUiVisibleRef.current = visible
      if (!visible) {
        revealGenRef.current += 1
        revealBusyRef.current = false
        setLevelUp(null)
        return
      }
      void runReveal()
    },
    [runReveal],
  )

  const showAsleep = useCallback((sleeping: boolean) => {
    if (sleeping) {
      if (asleepRef.current) return
      asleepRef.current = true
      setAsleep(true)
      setClosedEyes(true)
      setPose('sleep')
      startLullaby()
      startSnore()
      return
    }
    if (!asleepRef.current) return
    asleepRef.current = false
    setAsleep(false)
    setClosedEyes(false)
    stopLullaby()
    stopSnore()
    const current = saveRef.current
    setPose(current && isNeedy(current) ? 'sad' : 'idle')
  }, [])

  useEffect(() => {
    const stored = readSave(Date.now(), demoCub)
    const storedVisit = stored.lastVisit
    const awake = { ...stored, asleep: false }
    if (new URLSearchParams(window.location.search).has('lvl1')) awake.xp = 0
    commit(awake)
    showAsleep(false)
    presentedXpRef.current = awake.xp
    setPresentedXp(awake.xp)
    void reconcileCloudSave(awake, storedVisit).then((remote) => {
      const base = remote ?? saveRef.current ?? stored
      const next = { ...applyAbsence(base).save, asleep: false }
      if (new URLSearchParams(window.location.search).has('lvl1')) next.xp = 0
      commit(next)
      showAsleep(false)
      presentedXpRef.current = next.xp
      setPresentedXp(next.xp)
      cloudSettled.current = true
      collectWeeklyPrize()
    })
  }, [commit, collectWeeklyPrize, showAsleep])
  useEffect(() => {
    const catchUp = () => {
      const current = saveRef.current
      if (!current) return
      const storedVisit = cloudBaseVisit() || current.lastVisit
      const caught = { ...applyAbsence(current).save, asleep: false }
      void reconcileCloudSave(caught, storedVisit).then((remote) => {
        const latest = saveRef.current
        if (!latest) return
        const next = remote ? { ...applyAbsence(remote).save, asleep: false } : { ...applyAbsence(latest).save, asleep: false }
        commit(next)
        showAsleep(false)
        collectWeeklyPrize()
      })
    }
    const onVisible = () => {
      if (!cloudSettled.current) return
      if (document.visibilityState === 'hidden') {
        tuckIn()
        const current = saveRef.current
        if (current) void flushCloudSaveNow(current)
      }
      if (document.visibilityState === 'visible') catchUp()
    }
    const onHide = () => {
      if (!cloudSettled.current) return
      tuckIn()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pagehide', onHide, true)
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden' || !cloudSettled.current) return
      const current = saveRef.current
      if (!current || busyRef.current) return
      let next = decaySave(current, 1000, false)
      if (asleepRef.current) {
        next = regenEnergy({ ...next, asleep: true }, 1000)
        if (barIsFull(next.energy)) next.asleep = false
      }
      next.lastVisit = Date.now()
      commit(next)
      if (asleepRef.current && !next.asleep) showAsleep(false)
    }, 1000)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pagehide', onHide, true)
      window.clearInterval(id)
    }
  }, [collectWeeklyPrize, commit, showAsleep, tuckIn])

  useEffect(() => {
    return () => {
      if (poseTimer.current !== null) window.clearTimeout(poseTimer.current)
      revealGenRef.current += 1
      stopLullaby()
      stopSnore()
      setClosedEyes(false)
    }
  }, [])

  const holdPose = useCallback((nextPose: CubPose, ms: number) => {
    setPose(nextPose)
    if (poseTimer.current !== null) window.clearTimeout(poseTimer.current)
    poseTimer.current = window.setTimeout(() => {
      poseTimer.current = null
      busyRef.current = false
      setBusy(false)
      setToast(null)
      if (asleepRef.current) {
        setPose('sleep')
        return
      }
      const current = saveRef.current
      setPose(current && isNeedy(current) ? 'sad' : 'idle')
    }, ms)
  }, [])

  const care = useCallback(
    (action: Exclude<CareAction, 'sleep'>) => {
      const current = saveRef.current
      if (!current || busyRef.current || asleepRef.current) return
      const next = applyCare(current, action)
      if (!next) return
      busyRef.current = true
      setBusy(true)
      commit(next)
      noteLevel()
      if (action === 'feed') {
        playSlurp()
        showMeatMouth(2000)
      }
      if (action === 'clean') {
        playSplash()
        showWashGear(POSE_MS.clean)
      }
      holdPose(POSE_FOR[action], POSE_MS[action])
    },
    [commit, holdPose, noteLevel],
  )

  const toggleSleep = useCallback(() => {
    const current = saveRef.current
    if (!current || busyRef.current) return
    if (asleepRef.current) {
      commit({ ...current, asleep: false })
      showAsleep(false)
      return
    }
    if (barIsFull(current.energy)) return
    commit({ ...current, asleep: true })
    showAsleep(true)
  }, [commit, showAsleep])

  const pet = useCallback(() => {
    const current = saveRef.current
    if (!current || busyRef.current || asleepRef.current) return
    playRoar()
    showYellMouth(700)
    const next = applyPet(current)
    if (next) {
      commit(next)
      noteLevel()
    }
    busyRef.current = true
    setBusy(true)
    holdPose('react', 700)
  }, [commit, holdPose, noteLevel])

  /**
   * Hold the badge a new best just reached, if it is a tier the old best had not.
   * Some games save a best mid-run, so it pops up when that run ends (see noteDaily).
   */
  /** A new best: a badge it earns, or else how far it is from the next one, shown when the run ends. */
  const announceBadge = useCallback((game: DailyGame, before: number, after: number) => {
    if (!hasProfileCard(accountNameRef.current)) return
    const had = earnedBadges({ [game]: before })
    const fresh = earnedBadges({ [game]: after }).find((id) => !had.includes(id))
    if (fresh) {
      pendingBadges.current[game] = fresh
      delete pendingBests.current[game]
      return
    }
    // Spellitaire's total climbs on almost every win across its modes, so it only pops up for a badge.
    if (game === 'solitaire') return
    if (after > before && badgeProgress(game, after)) pendingBests.current[game] = after
  }, [])

  const dismissEarnedBadge = useCallback(() => setEarnedBadge(null), [])
  const dismissBestProgress = useCallback(() => setBestProgress(null), [])
  const dismissDemoScore = useCallback(() => setDemoScore(null), [])

  const recordFlightBest = useCallback((score: number) => {
    const current = saveRef.current
    if (!current) return
    const nextBest = Math.max(0, Math.floor(score))
    if (nextBest <= current.flightBest) return
    commit({ ...current, flightBest: nextBest })
    announceBadge('flight', current.flightBest, nextBest)
  }, [announceBadge, commit])

  const recordMatchBest = useCallback((score: number) => {
    const current = saveRef.current
    if (!current) return
    const nextBest = Math.max(0, Math.floor(score))
    if (nextBest <= current.matchBest) return
    commit({ ...current, matchBest: nextBest })
    announceBadge('match', current.matchBest, nextBest)
  }, [announceBadge, commit])

  const recordDojoBest = useCallback((score: number) => {
    const current = saveRef.current
    if (!current) return
    const nextBest = Math.max(0, Math.floor(score))
    if (nextBest <= current.dojoBest) return
    commit({ ...current, dojoBest: nextBest })
    announceBadge('dojo', current.dojoBest, nextBest)
  }, [announceBadge, commit])

  const recordArcherBest = useCallback((score: number) => {
    const current = saveRef.current
    if (!current) return
    const nextBest = Math.max(0, Math.floor(score))
    if (nextBest <= current.archerBest) return
    commit({ ...current, archerBest: nextBest })
    announceBadge('archer', current.archerBest, nextBest)
  }, [announceBadge, commit])

  const recordHoopsBest = useCallback((score: number) => {
    const current = saveRef.current
    if (!current) return
    const nextBest = Math.max(0, Math.floor(score))
    if (nextBest <= current.hoopsBest) return
    commit({ ...current, hoopsBest: nextBest })
    announceBadge('hoops', current.hoopsBest, nextBest)
  }, [announceBadge, commit])

  const recordBubbleBest = useCallback((score: number) => {
    const current = saveRef.current
    if (!current) return
    const nextBest = Math.max(0, Math.floor(score))
    if (nextBest <= current.bubbleBest) return
    commit({ ...current, bubbleBest: nextBest })
    announceBadge('bubble', current.bubbleBest, nextBest)
  }, [announceBadge, commit])

  const recordRiverBest = useCallback((score: number) => {
    const current = saveRef.current
    if (!current) return
    const nextBest = Math.max(0, Math.floor(score))
    if (nextBest <= current.riverBest) return
    commit({ ...current, riverBest: nextBest })
    announceBadge('river', current.riverBest, nextBest)
  }, [announceBadge, commit])

  const recordBaseballBest = useCallback((score: number) => {
    const current = saveRef.current
    if (!current) return
    const nextBest = Math.max(0, Math.floor(score))
    if (nextBest <= current.baseballBest) return
    commit({ ...current, baseballBest: nextBest })
    announceBadge('baseball', current.baseballBest, nextBest)
  }, [announceBadge, commit])

  /** Each mode and difficulty keeps its own best; badges go by them all added together, like the leaderboard. */
  const recordSolitaireBest = useCallback((score: number, key: SpellitaireKey) => {
    const current = saveRef.current
    if (!current) return
    const nextBest = Math.max(0, Math.floor(score))
    if (nextBest <= spellitaireBest(current, key)) return
    const next = withSpellitaireBest(current, key, nextBest)
    commit(next)
    announceBadge('solitaire', spellitaireTotal(current), spellitaireTotal(next))
  }, [announceBadge, commit])

  const setOutfits = useCallback((outfits: CubOutfits) => {
    const current = saveRef.current
    if (!current) return
    const safe = sanitizeOwnedOutfits(current, {
      old: { ...outfits.old },
      young: { ...outfits.young },
    })
    commit({
      ...current,
      outfits: safe,
    })
  }, [commit])

  const setSpecialCharacter = useCallback((id: SpecialCharacterId | null) => {
    const current = saveRef.current
    if (!current || current.specialCharacter === id) return
    commit({ ...current, specialCharacter: id })
  }, [commit])

  const startDaily = useCallback((game: DailyGame) => {
    const current = saveRef.current
    if (!current) return false
    // Demo players cannot buy drinks, so a run never costs energy.
    if (demoCub) {
      countDemo(`play:${game}`)
      return true
    }
    const cost = playEnergyCost(game)
    if (current.energy < cost) return false
    setRunBonus({ xp: 0, coins: 0 })
    const next: CubSave = { ...current, energy: current.energy - cost }
    const daily = dailyView(next.daily)
    if (daily.startedAt == null) {
      next.daily = { ...daily, startedAt: Date.now() }
      commit(next)
      void flushCloudSaveNow(next)
      void touchDailyBoard().then((patch) => {
        const latest = saveRef.current
        if (!patch || !latest) return
        const cash = noteEarnedCash(patch.cubCash)
        commit(applyWallet(latest, { ...patch, cubCash: cash }))
      })
      return true
    }
    commit(next)
    void flushCloudSaveNow(next)
    return true
  }, [commit])

  /**
   * A run is over. `board` sends the score to a different leaderboard key (Spellitaire Hard), and
   * `dailyPoints` replaces the score as the daily challenge progress (Spellitaire counts wins).
   */
  const noteDaily = useCallback((game: DailyGame, score: number, options: { board?: LeaderboardGame; dailyPoints?: number } = {}) => {
    // Every game reports here once its run is over, so this is when a badge earned in it pops up.
    const badge = pendingBadges.current[game]
    const best = pendingBests.current[game]
    if (badge) {
      delete pendingBadges.current[game]
      setEarnedBadge(badge)
    } else if (best !== undefined) {
      delete pendingBests.current[game]
      setBestProgress({ game, best })
    }
    const current = saveRef.current
    if (!current) return
    const gained = Math.max(0, Math.floor(score))
    if (demoCub) {
      // Nothing is saved in the demo. Show where this run would have placed instead.
      if (gained > 0) setDemoScore({ game, score: gained })
      return
    }
    const board = options.board ?? game
    if (gained > 0) {
      // Once saved, a run that reaches a board's all-time top 3 uploads its replay for the leaderboard.
      const run = replayRun()
      void submitLeaderboardScore(board, gained).then((saved) => {
        if (saved) void offerLeaderboardReplay(board, gained, run)
      })
    }
    // A running challenge on this board counts this run too. A sent one may have been accepted since the
    // list last loaded; the server only counts scores inside a challenge's 24 hours.
    const running = challengesRef.current?.challenges.some(
      (c) => c.board === board && (c.status === 'active' || (c.status === 'pending' && c.role === 'challenger')),
    )
    if (gained > 0 && running) {
      void submitChallengeScore(board, gained)
        .then(() => refreshChallenges())
        .catch(() => undefined)
    }
    // A run can raise the level or reach a badge.
    schedulePowerRefresh()
    const withWeek = gained > 0 ? withWeekScore(current, board, gained) : current
    const points = Math.max(0, Math.floor(options.dailyPoints ?? gained))
    if (points === 0) {
      if (withWeek !== current) commit(withWeek)
      return
    }
    const daily = dailyView(current.daily)
    commit({
      ...withWeek,
      daily: {
        ...daily,
        startedAt: daily.startedAt ?? Date.now(),
        scores: { ...daily.scores, [game]: (daily.scores[game] ?? 0) + points },
      },
    })
    void addDailyScore(game, points).then((patch) => {
      const latest = saveRef.current
      if (!patch || !latest) return
      const cash = noteEarnedCash(patch.cubCash)
      commit(applyWallet(latest, { ...patch, cubCash: cash }))
    })
  }, [commit, schedulePowerRefresh, refreshChallenges])

  /** Keeps the expected bonus leftover in step with the server once no game payouts are pending. */
  const noteServerRemainder = useCallback((patch: WalletPatch | null | undefined) => {
    if (patch?.bonusHundredths === undefined) return
    serverRemainderRef.current = patch.bonusHundredths
    if (pendingPayouts.current === 0) coinRemainderRef.current = patch.bonusHundredths
  }, [])

  const claimDaily = useCallback(async (taskId: string) => {
    const current = saveRef.current
    if (!current || demoCub) return false
    if (await walletActive()) {
      const result = await claimDailyTask(taskId)
      if (result.mode === 'local') {
        // The account database is not installed yet, so this claim stays on the device.
      } else {
        const latest = saveRef.current
        if (!result.patch || !latest || !(result.patch.granted && result.patch.granted > 0)) return false
        noteServerRemainder(result.patch)
        const cash = noteEarnedCash(result.patch.cubCash)
        commit(applyWallet(latest, { ...result.patch, cubCash: cash }))
        return true
      }
    }
    const task = DAILY_TASKS.find((item) => item.id === taskId)
    if (!task) return false
    const daily = dailyView(current.daily)
    if (daily.claimed.includes(task.id)) return false
    if ((daily.scores[task.game] ?? 0) < task.goal) return false
    commit({
      ...current,
      cubCash: current.cubCash + task.reward,
      daily: { ...daily, claimed: [...daily.claimed, task.id] },
    })
    return true
  }, [commit, noteServerRemainder])

  /** Records a roll's prize on the phone, for a player playing without the coin server. */
  const claimRoll = useCallback((prize: { trait: BonusTrait | null; coins: number }, extra: boolean) => {
    const current = saveRef.current
    if (!current || demoCub) return false
    const daily = dailyView(current.daily)
    if (extra ? !extraReady(daily) : !bonusReady(daily)) return false
    if (lockedCubCash() != null) return false
    const trait = prize.trait
    const coins = trait || !(BONUS_COIN_AMOUNTS as readonly number[]).includes(prize.coins) ? 0 : prize.coins
    const unlockedTraits =
      trait && !isTraitUnlocked(current, trait.age, trait.category, trait.name)
        ? [...new Set([...current.unlockedTraits, traitKey(trait.age, trait.category, trait.name)])]
        : current.unlockedTraits
    commit({
      ...current,
      cubCash: current.cubCash + coins,
      unlockedTraits,
      daily: extra
        ? { ...daily, extraClaimed: true, extraTrait: trait, extraCoins: coins }
        : { ...daily, bonusClaimed: true, bonusTrait: trait, bonusCoins: coins },
    })
    return true
  }, [commit])

  const claimDailyBonus = useCallback((prize: { trait: BonusTrait | null; coins: number }) => claimRoll(prize, false), [claimRoll])
  const claimDailyExtra = useCallback((prize: { trait: BonusTrait | null; coins: number }) => claimRoll(prize, true), [claimRoll])

  /** Rolls on the coin server: the usual roll, or the extra one for finishing every challenge. */
  const rollOnServer = useCallback(async (extra: boolean) => {
    const current = saveRef.current
    if (!current || demoCub) return null
    const spun = extra ? await rollDailyExtra() : await rollServerBonus()
    const latest = saveRef.current
    if (spun.mode === 'local' || !latest) return null
    if (spun.mode !== 'server') return false
    noteServerRemainder(spun.patch)
    const cash = noteEarnedCash(spun.patch.cubCash)
    commit(applyWallet(latest, { ...spun.patch, cubCash: cash }))
    return { trait: spun.trait, coins: spun.coins }
  }, [commit, noteServerRemainder])

  const rollDailyBonus = useCallback(() => rollOnServer(false), [rollOnServer])
  const rollDailyExtraBonus = useCallback(() => rollOnServer(true), [rollOnServer])

  /** Pays a run's Cub Cash to the server in the parts it accepts, or to the phone when signed out. */
  const payCubCash = useCallback(async (gain: number, source: GameCoinSource) => {
    if (await walletActive()) {
      const parts = payoutParts(source, gain)
      const waitGap = () => new Promise((resolve) => window.setTimeout(resolve, payoutGap(source) + 400))
      for (let index = 0; index < parts.length; index += 1) {
        if (index > 0) await waitGap()
        let result = await grantGameCoins(source, parts[index])
        if (result.mode !== 'server') {
          const latest = saveRef.current
          if (!latest) return
          const rest = parts.slice(index).reduce((sum, part) => sum + part, 0)
          commit({ ...latest, cubCash: Math.max(0, latest.cubCash + rest) })
          return
        }
        for (
          let attempt = 0;
          attempt < 4 && (!result.patch || !(result.patch.granted && result.patch.granted > 0));
          attempt += 1
        ) {
          await waitGap()
          result = await grantGameCoins(source, parts[index])
          if (result.mode !== 'server') break
        }
        if (result.mode !== 'server') {
          const latest = saveRef.current
          if (!latest) return
          const rest = parts.slice(index).reduce((sum, part) => sum + part, 0)
          commit({ ...latest, cubCash: Math.max(0, latest.cubCash + rest) })
          return
        }
        const latest = saveRef.current
        if (!result.patch || !latest || !(result.patch.granted && result.patch.granted > 0)) continue
        if (result.patch.bonusHundredths !== undefined) serverRemainderRef.current = result.patch.bonusHundredths
        const cash = noteEarnedCash(result.patch.cubCash)
        commit({ ...latest, cubCash: cash })
      }
      return
    }
    const latest = saveRef.current
    if (!latest) return
    commit({ ...latest, cubCash: Math.max(0, latest.cubCash + gain) })
  }, [commit])

  const addCubCash = useCallback((amount: number, source: GameCoinSource) => {
    const gain = Math.floor(amount)
    if (gain <= 0 || demoCub) return
    // The server adds the bonus as each part lands. Work out the same sum now for the results panel.
    const percent = cubPowerRef.current?.percent ?? 0
    if (percent > 0) {
      const expected = addBonusHundredths(coinRemainderRef.current, gain, percent)
      coinRemainderRef.current = expected.remainder
      if (expected.whole > 0) setRunBonus((tally) => ({ ...tally, coins: tally.coins + expected.whole }))
    }
    pendingPayouts.current += 1
    cashQueue.current = cashQueue.current
      .then(() => payCubCash(gain, source))
      .catch(() => undefined)
      .finally(() => {
        pendingPayouts.current -= 1
        if (pendingPayouts.current === 0 && serverRemainderRef.current !== null) {
          coinRemainderRef.current = serverRemainderRef.current
        }
      })
  }, [payCubCash])

  const purchaseTrait = useCallback(async (age: CharacterAge, category: TraitCategory, name: string) => {
    const current = saveRef.current
    if (!current) return { ok: false as const, reason: 'missing' as const }
    if (isTraitUnlocked(current, age, category, name)) {
      return { ok: true as const, alreadyOwned: true as const }
    }
    const price = traitPrice(age, category, name)
    if (price === null) {
      return { ok: true as const, alreadyOwned: true as const }
    }
    if (await walletActive()) {
      const result = await purchaseTraitOnServer(age, category, name)
      if (result.mode === 'local') {
        // Fall through to the device purchase until the account database is installed.
      } else {
        const latest = saveRef.current
        if (!latest || !result.ok) {
          return { ok: false as const, reason: result.mode === 'server' && !result.ok ? result.reason : 'missing' }
        }
        const xp = result.patch.xpGained ?? 0
        if (xp === 0) return { ok: true as const, alreadyOwned: true as const }
        noteLockedCash(result.patch.cubCash)
        const rewarded = applyReward(latest, xp, {})
        commit(applyWallet(rewarded, result.patch))
        noteLevel()
        schedulePowerRefresh()
        return { ok: true as const, alreadyOwned: false as const, xp }
      }
    }
    if (current.cubCash < price) {
      return { ok: false as const, reason: 'broke' as const }
    }
    const key = traitKey(age, category, name)
    const xp = traitXpBonus(price)
    const rewarded = applyReward(current, xp, {})
    commit({
      ...rewarded,
      cubCash: rewarded.cubCash - price,
      unlockedTraits: [...new Set([...current.unlockedTraits, key])],
    })
    noteLevel()
    return { ok: true as const, alreadyOwned: false as const, xp }
  }, [commit, noteLevel, schedulePowerRefresh])

  /** Game XP. xpGained is the game's own amount; Cub Power adds bonusXp on top. */
  const reward = useCallback(
    (baseXp: number, needs: Partial<Record<NeedKey, number>>) => {
      const current = saveRef.current
      if (!current) return { xpGained: 0, bonusXp: 0 }
      // Game XP is the same at every level.
      const xpGained = Math.max(0, baseXp)
      const percent = demoCub ? 0 : (cubPowerRef.current?.percent ?? 0)
      const bonus = addBonusHundredths(current.xpBonusHundredths, xpGained, percent)
      const next = { ...applyReward(current, xpGained + bonus.whole, needs), xpBonusHundredths: bonus.remainder }
      commit(next)
      noteLevel()
      if (bonus.whole > 0) setRunBonus((tally) => ({ ...tally, xp: tally.xp + bonus.whole }))
      return { xpGained, bonusXp: bonus.whole }
    },
    [commit, noteLevel],
  )

  useEffect(() => {
    if (!supabase) return
    let activeId: string | null = null
    const applySession = (user: Parameters<typeof usernameFromUser>[0] & { id?: string } | null | undefined) => {
      const userId = user?.id ?? null
      activeId = userId
      setAccountName(usernameFromUser(user))
      setAccountEth(ethFromUser(user))
      if (!userId) {
        setUsernameChangedAt(null)
        return
      }
      void loadDisplayedUsername(userId).then((name) => {
        if (activeId === userId && name) setAccountName(name)
      })
      void loadUsernameChangedAt(userId).then((changedAt) => {
        if (activeId === userId) setUsernameChangedAt(changedAt)
      })
    }
    void supabase.auth.getSession().then(({ data }) => applySession(data.session?.user))
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      applySession(session?.user)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const signIn = useCallback(async (username: string, password: string) => {
    const error = await signInAccount(username, password)
    if (error) return error
    const local = saveRef.current
    if (!local) return null
    const remote = await reconcileCloudSave(local)
    if (remote) {
      commit(remote)
      presentedXpRef.current = remote.xp
      setPresentedXp(remote.xp)
    }
    return null
  }, [commit])

  const signUp = useCallback(async (username: string, password: string, ethAddress = '') => {
    const local = saveRef.current
    if (!local) return 'Your cub is still waking up.'
    const error = await signUpAccount(username, password, local, ethAddress)
    if (error) return error
    const adopted = takeAdoptedSave()
    if (adopted) {
      commit(adopted)
      presentedXpRef.current = adopted.xp
      setPresentedXp(adopted.xp)
    }
    return null
  }, [commit])

  const signOut = useCallback(async () => {
    tuckIn()
    await signOutAccount()
  }, [tuckIn])

  const updateAccount = useCallback(async (username: string, eth: string, password: string) => {
    const error = await updateAccountSettings(username, eth, password)
    if (error) return error
    const nextName = username.trim()
    if (nextName !== accountName) setUsernameChangedAt(new Date().toISOString())
    setAccountName(nextName)
    setAccountEth(normalizeEthAddress(eth))
    return null
  }, [accountName])

  const buyDrink = useCallback(async (drink: DrinkId) => {
    const spec = DRINKS[drink]
    const opened = saveRef.current
    if (!opened || demoCub) return { ok: false as const, reason: 'missing' as const }
    if (barIsFull(opened.energy)) return { ok: false as const, reason: 'full' as const }
    if (await walletActive()) {
      // The shop checks the saved energy. Upload the bar on the phone first,
      // or a drink is refused while that bar still has room.
      await flushCloudSaveNow(saveRef.current ?? opened)
      const fresh = saveRef.current
      if (!fresh) return { ok: false as const, reason: 'missing' as const }
      if (barIsFull(fresh.energy)) return { ok: false as const, reason: 'full' as const }
      const result = await buyDrinkOnServer(drink)
      if (result.mode !== 'local') {
        const latest = saveRef.current
        if (!result.ok || !latest) {
          const reason = result.mode === 'server' && !result.ok ? result.reason : ('missing' as const)
          if (reason === 'full' && latest && !barIsFull(latest.energy)) {
            return { ok: false as const, reason: 'missing' as const }
          }
          return { ok: false as const, reason }
        }
        noteLockedCash(result.patch.cubCash)
        const energy = result.patch.energy ?? clampNeed(latest.energy + spec.energy)
        commit(applyWallet({ ...latest, energy, asleep: energy >= 100 ? false : latest.asleep }, result.patch))
        if (energy >= 100) showAsleep(false)
        return { ok: true as const }
      }
    }
    const current = saveRef.current
    if (!current) return { ok: false as const, reason: 'missing' as const }
    if (barIsFull(current.energy)) return { ok: false as const, reason: 'full' as const }
    if (current.cubCash < spec.price) return { ok: false as const, reason: 'broke' as const }
    const energy = clampNeed(current.energy + spec.energy)
    commit({ ...current, cubCash: current.cubCash - spec.price, energy, asleep: energy >= 100 ? false : current.asleep })
    if (energy >= 100) showAsleep(false)
    return { ok: true as const }
  }, [commit, showAsleep])

  const buyNft = useCallback(async (token: string, eth: string) => {
    const price = nftPrice(token)
    const address = normalizeEthAddress(eth)
    if (price == null || !address || ethAddressError(eth) || demoCub) {
      return { ok: false as const, reason: 'missing' as const }
    }
    const opened = saveRef.current
    if (!opened) return { ok: false as const, reason: 'missing' as const }
    if (opened.cubCash < price) return { ok: false as const, reason: 'broke' as const }
    if (!(await walletActive())) return { ok: false as const, reason: 'missing' as const }
    const result = await redeemNftOnServer(token, address)
    if (result.mode !== 'server') return { ok: false as const, reason: 'missing' as const }
    if (!result.ok) return { ok: false as const, reason: result.reason }
    const latest = saveRef.current
    if (!latest) return { ok: false as const, reason: 'missing' as const }
    noteLockedCash(result.patch.cubCash)
    commit(applyWallet(latest, result.patch))
    return { ok: true as const }
  }, [commit])

  const rememberHalloween = useCallback((on: boolean) => {
    const current = saveRef.current
    if (!current || current.halloween === on) return
    const next = { ...current, halloween: on }
    commit(next)
    void flushCloudSaveNow(next)
  }, [commit])

  const rememberChristmas = useCallback((on: boolean) => {
    const current = saveRef.current
    if (!current || current.christmas === on) return
    const next = { ...current, christmas: on }
    commit(next)
    void flushCloudSaveNow(next)
  }, [commit])

  const displayPose: CubPose = asleep
    ? 'sleep'
    : pose === 'idle' && save && isNeedy(save)
      ? 'sad'
      : pose

  return {
    save,
    pose: displayPose,
    toast,
    levelUp,
    presentedXp,
    busy,
    asleep,
    care,
    toggleSleep,
    pet,
    reward,
    recordFlightBest,
    recordMatchBest,
    recordDojoBest,
    recordArcherBest,
    recordHoopsBest,
    recordBubbleBest,
    recordRiverBest,
    recordBaseballBest,
    recordSolitaireBest,
    startDaily,
    noteDaily,
    claimDaily,
    claimDailyBonus,
    claimDailyExtra,
    rollDailyBonus,
    rollDailyExtraBonus,
    setOutfits,
    setSpecialCharacter,
    addCubCash,
    purchaseTrait,
    buyDrink,
    buyNft,
    rememberHalloween,
    rememberChristmas,
    earnedBadge,
    dismissEarnedBadge,
    bestProgress,
    dismissBestProgress,
    cubPower,
    refreshCubPower,
    runBonus,
    powerNewGame,
    dismissPowerNewGame,
    powerNotice: powerNotices[0] ?? null,
    dismissPowerNotice,
    demoScore,
    dismissDemoScore,
    setLevelUiVisible,
    accountName,
    accountEth,
    usernameChangedAt,
    signIn,
    signUp,
    signOut,
    updateAccount,
    collectWeeklyPrize,
    challenges,
    refreshChallenges,
    applyServerCash,
    challengeNotice: challenges?.notices[0] ?? null,
    dismissChallengeNotices,
  }
}

export type CubController = ReturnType<typeof useCub>
