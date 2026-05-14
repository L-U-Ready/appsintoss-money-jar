import { getPersistedValue, setPersistedValue } from './storage';
import {
  getActiveObstacleEvent,
  getCoinDropIntervalMs as getObstacleCoinDropIntervalMs,
  getHourlyCoins as getObstacleHourlyCoins,
  getNextCoinRemainingMs as getObstacleNextCoinRemainingMs,
  getObstacleSafeRemainingMinutes,
  getPendingCoins as getObstaclePendingCoins,
  isObstacleSafe,
  ObstacleEvent,
  resolveObstacleEvent,
} from './reward-events';

export type RewardReason =
  | 'claim'
  | 'super_mouse'
  | 'golden_jar'
  | 'obstacle_event'
  | 'friend_invite'
  | 'jar_completed';

export type RewardLedgerItem = {
  id: string;
  userHash: string;
  reason: RewardReason;
  rewardKey: string;
  amount: number;
  createdAt: string;
};

export type JarLevel = {
  name: string;
  minCoins: number;
  nextCoins: number | null;
};

export type RewardState = {
  userHash: string;
  coins: number;
  jarGoal: number;
  streak: number;
  lastVisitDate: string | null;
  lastClaimedAt: string;
  obstacleSafeUntil: string | null;
  superMouseBonus: number;
  obstacleEvent: ObstacleEvent | null;
  obstacleEventStartedAt: string | null;
  openedGoldenJarToday: boolean;
  invitedToday: boolean;
  completedJars: number;
  ledger: RewardLedgerItem[];
};

type LegacyRewardState = Partial<RewardState> & {
  towerGoal?: number;
  completedTowers?: number;
  teachingBonus?: number;
  wobbleEvent?: ObstacleEvent | null;
  wobbleEventStartedAt?: string | null;
  steadyUntil?: string | null;
  openedGoldenFloorToday?: boolean;
  boostUntil?: string | null;
  catSafeUntil?: string | null;
  catEventActive?: boolean;
  ledger?: RewardLedgerItem[];
};

const STORAGE_PREFIX = 'money-jar:state:';
const DEFAULT_JAR_GOAL = 10000;
const OBSTACLE_SAFE_HOURS = 1;
const SUPER_MOUSE_BONUS = 120;
const LEVELS: JarLevel[] = [
  { name: '작은 돈항아리', minCoins: 0, nextCoins: 2500 },
  { name: '든든한 돈항아리', minCoins: 2500, nextCoins: 5000 },
  { name: '황금 돈항아리', minCoins: 5000, nextCoins: 8000 },
  { name: '가득 찬 돈항아리', minCoins: 8000, nextCoins: null },
];

export function createInitialState(userHash: string): RewardState {
  return {
    userHash,
    coins: 0,
    jarGoal: DEFAULT_JAR_GOAL,
    streak: 1,
    lastVisitDate: getTodayKey(),
    lastClaimedAt: new Date().toISOString(),
    obstacleSafeUntil: null,
    superMouseBonus: 0,
    obstacleEvent: null,
    obstacleEventStartedAt: null,
    openedGoldenJarToday: false,
    invitedToday: false,
    completedJars: 0,
    ledger: [],
  };
}

export async function loadRewardState(userHash: string): Promise<RewardState> {
  const raw = await getPersistedValue(`${STORAGE_PREFIX}${userHash}`);
  if (raw == null) {
    const initial = createInitialState(userHash);
    await saveRewardState(initial);
    return initial;
  }

  const saved = JSON.parse(raw) as LegacyRewardState;
  const today = getTodayKey();
  const ledger = saved.ledger ?? [];
  const hasObstacleMarker =
    saved.obstacleEventStartedAt != null || saved.wobbleEventStartedAt != null;

  const next: RewardState = {
    userHash,
    coins: saved.coins ?? 0,
    jarGoal: saved.jarGoal ?? saved.towerGoal ?? DEFAULT_JAR_GOAL,
    streak: getNextStreak(saved.lastVisitDate ?? null, saved.streak ?? 1),
    lastVisitDate: today,
    lastClaimedAt: saved.lastClaimedAt ?? new Date().toISOString(),
    obstacleSafeUntil:
      saved.obstacleSafeUntil ?? saved.steadyUntil ?? saved.catSafeUntil ?? saved.boostUntil ?? null,
    superMouseBonus: saved.superMouseBonus ?? saved.teachingBonus ?? 0,
    obstacleEvent: hasObstacleMarker ? (saved.obstacleEvent ?? saved.wobbleEvent ?? null) : null,
    obstacleEventStartedAt: saved.obstacleEventStartedAt ?? saved.wobbleEventStartedAt ?? null,
    openedGoldenJarToday: ledger.some((item) => item.rewardKey === `${today}:golden_jar`),
    invitedToday: ledger.some((item) => item.rewardKey === `${today}:friend_invite`),
    completedJars: saved.completedJars ?? saved.completedTowers ?? 0,
    ledger,
  };

  const resolvedEvent = resolveObstacleEvent(next, !hasObstacleMarker && saved.catEventActive === true);
  next.obstacleEvent = resolvedEvent.obstacleEvent;
  next.obstacleEventStartedAt = resolvedEvent.obstacleEventStartedAt;

  if (
    next.lastVisitDate !== saved.lastVisitDate ||
    next.streak !== saved.streak ||
    next.obstacleEvent !== saved.obstacleEvent ||
    next.obstacleEventStartedAt !== saved.obstacleEventStartedAt ||
    next.obstacleSafeUntil !== saved.obstacleSafeUntil
  ) {
    await saveRewardState(next);
  }

  return next;
}

export async function saveRewardState(state: RewardState) {
  await setPersistedValue(`${STORAGE_PREFIX}${state.userHash}`, JSON.stringify(state));
}

export async function grantReward(
  state: RewardState,
  reward: Omit<RewardLedgerItem, 'id' | 'userHash' | 'createdAt'>,
) {
  if (state.ledger.some((item) => item.rewardKey === reward.rewardKey)) {
    return { state, granted: false };
  }

  const item: RewardLedgerItem = {
    ...reward,
    id: crypto.randomUUID(),
    userHash: state.userHash,
    createdAt: new Date().toISOString(),
  };

  const next: RewardState = {
    ...state,
    coins: Math.min(state.coins + reward.amount, state.jarGoal),
    openedGoldenJarToday: state.openedGoldenJarToday || reward.reason === 'golden_jar',
    invitedToday: state.invitedToday || reward.reason === 'friend_invite',
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return { state: next, granted: true };
}

export async function claimAccumulatedCoins(state: RewardState) {
  const pending = getPendingCoins(state);
  const bonus = state.superMouseBonus;
  if (pending + bonus <= 0) {
    return { state, claimed: 0 };
  }

  const amount = pending + bonus;
  const item: RewardLedgerItem = {
    id: crypto.randomUUID(),
    userHash: state.userHash,
    reason: bonus > 0 ? 'super_mouse' : 'claim',
    rewardKey: `${new Date().toISOString()}:${bonus > 0 ? 'super_mouse' : 'claim'}`,
    amount,
    createdAt: new Date().toISOString(),
  };

  const next: RewardState = {
    ...state,
    coins: Math.min(state.coins + amount, state.jarGoal),
    lastClaimedAt: new Date().toISOString(),
    superMouseBonus: 0,
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return { state: next, claimed: amount };
}

export async function summonSuperMouse(state: RewardState) {
  const next: RewardState = {
    ...state,
    superMouseBonus: Math.max(state.superMouseBonus, SUPER_MOUSE_BONUS),
  };

  await saveRewardState(next);
  return next;
}

export async function clearObstacleEvent(state: RewardState) {
  const obstacleSafeUntil = new Date(Date.now() + OBSTACLE_SAFE_HOURS * 60 * 60 * 1000).toISOString();
  const item: RewardLedgerItem = {
    id: crypto.randomUUID(),
    userHash: state.userHash,
    reason: 'obstacle_event',
    rewardKey: `${getTodayKey()}:obstacle_event:${crypto.randomUUID()}`,
    amount: 0,
    createdAt: new Date().toISOString(),
  };

  const next: RewardState = {
    ...state,
    obstacleSafeUntil,
    obstacleEvent: null,
    obstacleEventStartedAt: null,
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return next;
}

export async function completeJar(state: RewardState) {
  if (state.coins < state.jarGoal) {
    return { state, completed: false };
  }

  const item: RewardLedgerItem = {
    id: crypto.randomUUID(),
    userHash: state.userHash,
    reason: 'jar_completed',
    rewardKey: `${getTodayKey()}:jar_completed:${crypto.randomUUID()}`,
    amount: state.jarGoal,
    createdAt: new Date().toISOString(),
  };

  const next: RewardState = {
    ...state,
    coins: 0,
    completedJars: state.completedJars + 1,
    jarGoal: Math.round(state.jarGoal * 1.15),
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return { state: next, completed: true };
}

export function getPendingCoins(state: RewardState) {
  return getObstaclePendingCoins(state);
}

export function getNextCoinRemainingMs(state: RewardState) {
  return getObstacleNextCoinRemainingMs(state);
}

export function getCoinDropIntervalMs(state: RewardState) {
  return getObstacleCoinDropIntervalMs(state);
}

export function getHourlyCoins(state: RewardState) {
  return getObstacleHourlyCoins(state);
}

export function isObstacleProtectionActive(state: RewardState) {
  return isObstacleSafe(state);
}

export function getObstacleProtectionRemainingMinutes(state: RewardState) {
  return getObstacleSafeRemainingMinutes(state);
}

export function getCurrentObstacleEvent(state: RewardState) {
  return getActiveObstacleEvent(state);
}

export function getSuperMouseBonus() {
  return SUPER_MOUSE_BONUS;
}

export function getGoldenJarCoins() {
  const rewards = [120, 160, 200, 240, 300, 500];
  return rewards[Math.floor(Math.random() * rewards.length)];
}

export function getCurrentLevel(coins: number) {
  return [...LEVELS].reverse().find((level) => coins >= level.minCoins) ?? LEVELS[0];
}

export function getJarProgress(state: RewardState) {
  return Math.min((state.coins / state.jarGoal) * 100, 100);
}

export function getTodayKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getNextStreak(lastVisitDate: string | null, currentStreak: number) {
  if (lastVisitDate == null) {
    return 1;
  }

  if (lastVisitDate === getTodayKey()) {
    return currentStreak;
  }

  if (lastVisitDate === getYesterdayKey()) {
    return currentStreak + 1;
  }

  return 1;
}

function getYesterdayKey() {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(yesterday);
}
