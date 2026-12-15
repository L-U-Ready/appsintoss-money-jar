import { getPersistedValue, setPersistedValue } from './storage';
import {
  getDailyCheckInRewardAmount,
  getNextCheckInBonusLabel,
  isDailyCheckInAvailable,
} from './check-in';
import {
  getActiveObstacleEvent,
  getCoinDropIntervalMs as getObstacleCoinDropIntervalMs,
  getHourlyCoins as getObstacleHourlyCoins,
  getNextCoinRemainingMs as getObstacleNextCoinRemainingMs,
  getObstacleSafeRemainingMinutes,
  getMaxAccumulationHours,
  getPendingCoins as getObstaclePendingCoins,
  isObstacleSafe,
  ObstacleEvent,
  resolveObstacleEvent,
} from './reward-events';
import {
  FRIEND_INVITE_REWARD,
  getFriendInviteRewardKey,
  getFriendInviteStatus,
  migrateFriendInviteProgress,
  recordFriendInvite,
} from './friend-invite';
import { cancelVisitMission, completeVisitMission, startVisitMission } from './visit-mission';

export type RewardReason =
  | 'claim'
  | 'super_mouse'
  | 'golden_jar'
  | 'obstacle_event'
  | 'friend_invite'
  | 'jar_completed'
  | 'daily_check_in'
  | 'jar_repaired'
  | 'promotion_point';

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
  jarBrokenUntil: string | null;
  streak: number;
  lastVisitDate: string | null;
  lastCheckInDate: string | null;
  lastClaimedAt: string;
  obstacleSafeUntil: string | null;
  superMouseBonus: number;
  obstacleEvent: ObstacleEvent | null;
  obstacleEventStartedAt: string | null;
  openedGoldenJarToday: boolean;
  invitedToday: boolean;
  friendInviteDate: string | null;
  friendInvitesToday: number;
  friendInviteTotal: number;
  /** 방문 미션('함께 보면 좋은 미니앱' 둘러보고 오기) 상태. src/visit-mission.ts 참고. */
  visitMissionDate: string | null;
  visitMissionPendingAt: string | null;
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
  jarBrokenUntil?: string | null;
  ledger?: RewardLedgerItem[];
};

const STORAGE_PREFIX = 'money-jar:state:';
const DEFAULT_JAR_GOAL = 1000;
const JAR_BREAK_EVERY = 5;
const JAR_REPAIR_MINUTES = 30;
const OBSTACLE_SAFE_HOURS = 1;
const SUPER_MOUSE_BONUS = 250;
const LEVELS: JarLevel[] = [
  { name: '새 돈항아리', minCoins: 0, nextCoins: 250 },
  { name: '묵직한 돈항아리', minCoins: 250, nextCoins: 600 },
  { name: '가득 찬 돈항아리', minCoins: 600, nextCoins: 900 },
  { name: '바꿀 준비 완료', minCoins: 900, nextCoins: null },
];

export function createInitialState(userHash: string): RewardState {
  return {
    userHash,
    coins: 0,
    jarGoal: DEFAULT_JAR_GOAL,
    jarBrokenUntil: null,
    streak: 1,
    lastVisitDate: getTodayKey(),
    lastCheckInDate: null,
    lastClaimedAt: new Date().toISOString(),
    obstacleSafeUntil: null,
    superMouseBonus: 0,
    obstacleEvent: null,
    obstacleEventStartedAt: null,
    openedGoldenJarToday: false,
    invitedToday: false,
    friendInviteDate: null,
    friendInvitesToday: 0,
    friendInviteTotal: 0,
    visitMissionDate: null,
    visitMissionPendingAt: null,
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
  const savedCoins = saved.coins ?? 0;
  const legacySuperMouseBonus = saved.superMouseBonus ?? saved.teachingBonus ?? 0;
  const migratedSuperMouseBonus = Math.min(legacySuperMouseBonus, Math.max(DEFAULT_JAR_GOAL - savedCoins, 0));
  const streak = getNextStreak(saved.lastVisitDate ?? null, saved.streak ?? 1);
  const migratedLedger =
    migratedSuperMouseBonus > 0
      ? [
          {
            id: createId(),
            userHash,
            reason: 'super_mouse' as const,
            rewardKey: `${new Date().toISOString()}:legacy_super_mouse`,
            amount: migratedSuperMouseBonus,
            createdAt: new Date().toISOString(),
          },
          ...ledger,
        ].slice(0, 40)
      : ledger;

  const next: RewardState = {
    userHash,
    coins: savedCoins + migratedSuperMouseBonus,
    jarGoal: DEFAULT_JAR_GOAL,
    jarBrokenUntil: saved.jarBrokenUntil ?? null,
    streak,
    lastVisitDate: today,
    lastCheckInDate: saved.lastCheckInDate ?? null,
    lastClaimedAt: saved.lastClaimedAt ?? new Date().toISOString(),
    obstacleSafeUntil:
      saved.obstacleSafeUntil ?? saved.steadyUntil ?? saved.catSafeUntil ?? saved.boostUntil ?? null,
    superMouseBonus: 0,
    obstacleEvent: hasObstacleMarker ? (saved.obstacleEvent ?? saved.wobbleEvent ?? null) : null,
    obstacleEventStartedAt: saved.obstacleEventStartedAt ?? saved.wobbleEventStartedAt ?? null,
    openedGoldenJarToday: migratedLedger.some((item) => item.rewardKey === `${today}:golden_jar`),
    invitedToday: migratedLedger.some((item) => item.rewardKey.startsWith(`${today}:friend_invite`)),
    ...migrateFriendInviteProgress(saved, migratedLedger, today),
    visitMissionDate: saved.visitMissionDate ?? null,
    visitMissionPendingAt: saved.visitMissionPendingAt ?? null,
    completedJars: saved.completedJars ?? saved.completedTowers ?? 0,
    ledger: migratedLedger,
  };

  const resolvedEvent = resolveObstacleEvent(next, !hasObstacleMarker && saved.catEventActive === true);
  next.obstacleEvent = resolvedEvent.obstacleEvent;
  next.obstacleEventStartedAt = resolvedEvent.obstacleEventStartedAt;

  if (
    next.lastVisitDate !== saved.lastVisitDate ||
    next.streak !== saved.streak ||
    next.lastCheckInDate !== saved.lastCheckInDate ||
    next.coins !== saved.coins ||
    next.superMouseBonus !== saved.superMouseBonus ||
    next.ledger !== ledger ||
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

  const amount = Math.min(reward.amount, Math.max(state.jarGoal - state.coins, 0));
  if (amount <= 0) {
    return { state, granted: false };
  }

  const item: RewardLedgerItem = {
    ...reward,
    amount,
    id: createId(),
    userHash: state.userHash,
    createdAt: new Date().toISOString(),
  };

  const next: RewardState = {
    ...state,
    coins: state.coins + amount,
    openedGoldenJarToday: state.openedGoldenJarToday || reward.reason === 'golden_jar',
    invitedToday: state.invitedToday || reward.reason === 'friend_invite',
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return { state: next, granted: true };
}

export async function grantFriendInviteReward(state: RewardState, today = getTodayKey()) {
  const status = getFriendInviteStatus(state, today);
  if (!status.available) {
    return { state, granted: false, amount: 0, blockedBy: status.blockedBy };
  }

  const result = await grantReward(state, {
    reason: 'friend_invite',
    rewardKey: getFriendInviteRewardKey(today, status.todayCount),
    amount: FRIEND_INVITE_REWARD,
  });

  if (!result.granted) {
    return { state, granted: false, amount: 0, blockedBy: 'jar_full' as const };
  }

  const next = recordFriendInvite(result.state, today);
  await saveRewardState(next);
  return { state: next, granted: true, amount: result.state.coins - state.coins, blockedBy: null };
}

export async function claimDailyCheckIn(state: RewardState, today = getTodayKey()) {
  if (!isDailyCheckInAvailable(state, today)) {
    return { state, checkedIn: false, amount: 0 };
  }

  const amount = getDailyCheckInRewardAmount(state.streak);
  const result = await grantReward(state, {
    reason: 'daily_check_in',
    rewardKey: `${today}:daily_check_in`,
    amount,
  });

  if (!result.granted) {
    return { state, checkedIn: false, amount: 0 };
  }

  const next: RewardState = {
    ...result.state,
    lastCheckInDate: today,
  };

  await saveRewardState(next);
  return { state: next, checkedIn: true, amount: result.state.coins - state.coins };
}

export async function claimAccumulatedCoins(state: RewardState, now = Date.now()) {
  if (isJarBroken(state, now)) {
    return { state, claimed: 0 };
  }

  const pending = getPendingCoins(state, now);
  const capacity = Math.max(state.jarGoal - state.coins, 0);
  const amount = Math.min(pending, capacity);
  if (amount <= 0) {
    return { state, claimed: 0 };
  }

  const item: RewardLedgerItem = {
    id: createId(),
    userHash: state.userHash,
    reason: 'claim',
    rewardKey: `${new Date(now).toISOString()}:claim`,
    amount,
    createdAt: new Date(now).toISOString(),
  };

  const intervalMs = getCoinDropIntervalMs(state, now);
  const elapsedMs = Math.max(now - new Date(state.lastClaimedAt).getTime(), 0);
  const remainderMs = elapsedMs % intervalMs;
  const next: RewardState = {
    ...state,
    coins: state.coins + amount,
    lastClaimedAt: new Date(now - remainderMs).toISOString(),
    superMouseBonus: 0,
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return { state: next, claimed: amount };
}

export async function clearObstacleEvent(state: RewardState) {
  const obstacleSafeUntil = new Date(Date.now() + OBSTACLE_SAFE_HOURS * 60 * 60 * 1000).toISOString();
  const item: RewardLedgerItem = {
    id: createId(),
    userHash: state.userHash,
    reason: 'obstacle_event',
    rewardKey: `${getTodayKey()}:obstacle_event:${createId()}`,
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

/** '함께 보면 좋은 미니앱'에서 앱을 눌렀을 때 '나갔다 오는 중'을 저장한다(오늘 이미 불렀으면 안 함). */
export async function startVisitMissionReward(state: RewardState, today = getTodayKey(), now = Date.now()) {
  const result = startVisitMission(state, today, now);
  if (!result.started) {
    return { state, started: false };
  }

  await saveRewardState(result.progress);
  return { state: result.progress, started: true };
}

/** 이동하지 못했을 때 '나갔다 오는 중'을 지운다. */
export async function cancelVisitMissionReward(state: RewardState) {
  const next = cancelVisitMission(state);
  if (next !== state) {
    await saveRewardState(next);
  }
  return next;
}

/** 돌아왔을 때 오늘 첫 방문이면 보초 동전쥐 1시간 보호를 켜고 지금 방해 이벤트를 치운다. */
export async function completeVisitMissionReward(state: RewardState, today = getTodayKey(), now = Date.now()) {
  const result = completeVisitMission(state, today, now);
  if (result.progress === state) {
    return { state, completed: false };
  }

  if (!result.completed) {
    await saveRewardState(result.progress);
    return { state: result.progress, completed: false };
  }

  const item: RewardLedgerItem = {
    id: createId(),
    userHash: state.userHash,
    reason: 'obstacle_event',
    rewardKey: `${today}:obstacle_event:visit_mission`,
    amount: 0,
    createdAt: new Date(now).toISOString(),
  };
  const next: RewardState = {
    ...result.progress,
    obstacleEvent: null,
    obstacleEventStartedAt: null,
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return { state: next, completed: true };
}

export async function completeJar(state: RewardState) {
  if (state.coins < state.jarGoal) {
    return { state, completed: false };
  }

  const completedJars = state.completedJars + 1;
  const jarBrokenUntil =
    completedJars % JAR_BREAK_EVERY === 0
      ? new Date(Date.now() + JAR_REPAIR_MINUTES * 60 * 1000).toISOString()
      : null;
  const item: RewardLedgerItem = {
    id: createId(),
    userHash: state.userHash,
    reason: 'jar_completed',
    rewardKey: `${getTodayKey()}:jar_completed:${createId()}`,
    amount: state.jarGoal,
    createdAt: new Date().toISOString(),
  };

  const next: RewardState = {
    ...state,
    coins: 0,
    completedJars,
    jarGoal: DEFAULT_JAR_GOAL,
    jarBrokenUntil,
    lastClaimedAt: new Date().toISOString(),
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return { state: next, completed: true, jarBroke: jarBrokenUntil != null };
}

export async function repairJar(state: RewardState) {
  const item: RewardLedgerItem = {
    id: createId(),
    userHash: state.userHash,
    reason: 'jar_repaired',
    rewardKey: `${getTodayKey()}:jar_repaired:${createId()}`,
    amount: 0,
    createdAt: new Date().toISOString(),
  };
  const next: RewardState = {
    ...state,
    jarBrokenUntil: null,
    lastClaimedAt: new Date().toISOString(),
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return next;
}

export async function recordPromotionPointReward(state: RewardState, amount: number, promotionKey: string) {
  const item: RewardLedgerItem = {
    id: createId(),
    userHash: state.userHash,
    reason: 'promotion_point',
    rewardKey: `promotion_point:${promotionKey}`,
    amount,
    createdAt: new Date().toISOString(),
  };

  const next: RewardState = {
    ...state,
    ledger: [item, ...state.ledger].slice(0, 40),
  };

  await saveRewardState(next);
  return next;
}

export function getPendingCoins(state: RewardState, now = Date.now()) {
  if (isJarBroken(state, now)) {
    return 0;
  }

  return getObstaclePendingCoins(state, now);
}

export function getNextCoinRemainingMs(state: RewardState, now = Date.now()) {
  return getObstacleNextCoinRemainingMs(state, now);
}

export function getCoinDropIntervalMs(state: RewardState, now = Date.now()) {
  return getObstacleCoinDropIntervalMs(state, now);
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
  const rewards = [300, 350, 400, 450, 500, 600];
  return rewards[Math.floor(Math.random() * rewards.length)];
}

export function getCurrentLevel(coins: number) {
  return [...LEVELS].reverse().find((level) => coins >= level.minCoins) ?? LEVELS[0];
}

export function getJarProgress(state: RewardState) {
  return Math.min((state.coins / state.jarGoal) * 100, 100);
}

export function isJarBroken(state: RewardState, _now = Date.now()) {
  return state.jarBrokenUntil != null;
}

export function isJarRepairReady(state: RewardState, now = Date.now()) {
  return state.jarBrokenUntil != null && new Date(state.jarBrokenUntil).getTime() <= now;
}

export function getJarRepairRemainingMs(state: RewardState, now = Date.now()) {
  if (state.jarBrokenUntil == null) {
    return 0;
  }

  return Math.max(new Date(state.jarBrokenUntil).getTime() - now, 0);
}

export function getRewardMaxAccumulationHours() {
  return getMaxAccumulationHours();
}

export { getDailyCheckInRewardAmount, getNextCheckInBonusLabel, isDailyCheckInAvailable };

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

function createId() {
  return crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
