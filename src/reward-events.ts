export type ObstacleEvent = 'cat_nap' | 'coin_thief';

export type RewardState = {
  lastClaimedAt: string;
  obstacleEvent: ObstacleEvent | null;
  obstacleEventStartedAt?: string | null;
  obstacleSafeUntil: string | null;
};

const COINS_PER_TRIP = 3;
const THIEF_COINS_PER_TRIP = 2;
const NORMAL_COIN_DROP_INTERVAL_MS = 5 * 60 * 1000;
const CAT_COIN_DROP_INTERVAL_MS = 8 * 60 * 1000;
const MAX_ACCUMULATION_HOURS = 12;
const OBSTACLE_EVENT_DURATION_MS = 30 * 60 * 1000;
const OBSTACLE_EVENT_CHANCE = 0.25;

export function getActiveObstacleEvent(state: RewardState, now = Date.now()) {
  if (isObstacleSafe(state, now) || isObstacleExpired(state, now)) {
    return null;
  }

  return state.obstacleEvent;
}

export function getPendingCoins(state: RewardState, now = Date.now()) {
  const elapsedMs = now - new Date(state.lastClaimedAt).getTime();
  const maxElapsedMs = MAX_ACCUMULATION_HOURS * 60 * 60 * 1000;
  const elapsedForRewardMs = Math.min(elapsedMs, maxElapsedMs);
  const trips = Math.floor(elapsedForRewardMs / getCoinDropIntervalMs(state, now));
  return trips * getCoinsPerTrip(state, now);
}

export function getNextCoinRemainingMs(state: RewardState, now = Date.now()) {
  const elapsedMs = now - new Date(state.lastClaimedAt).getTime();
  const intervalMs = getCoinDropIntervalMs(state, now);
  const remainder = elapsedMs % intervalMs;
  return remainder === 0 ? intervalMs : intervalMs - remainder;
}

export function getCoinDropIntervalMs(state: RewardState, now = Date.now()) {
  return getActiveObstacleEvent(state, now) === 'cat_nap' ? CAT_COIN_DROP_INTERVAL_MS : NORMAL_COIN_DROP_INTERVAL_MS;
}

export function getHourlyCoins(state: RewardState) {
  return Math.floor((60 * 60 * 1000 * getCoinsPerTrip(state)) / getCoinDropIntervalMs(state));
}

export function getObstacleSafeRemainingMinutes(state: RewardState, now = Date.now()) {
  if (!isObstacleSafe(state, now) || state.obstacleSafeUntil == null) {
    return 0;
  }

  return Math.ceil((new Date(state.obstacleSafeUntil).getTime() - now) / 1000 / 60);
}

export function isObstacleSafe(state: RewardState, now = Date.now()) {
  return state.obstacleSafeUntil != null && new Date(state.obstacleSafeUntil).getTime() > now;
}

export function resolveObstacleEventForTest(state: RewardState, event: ObstacleEvent | null, now = Date.now()) {
  if (event == null) {
    return { ...state, obstacleEvent: null };
  }

  return {
    ...state,
    obstacleEvent: event,
    obstacleEventStartedAt: new Date(now).toISOString(),
  };
}

export function resolveObstacleEvent<T extends RewardState & { obstacleEventStartedAt: string | null }>(
  state: T,
  skipRandomActivation: boolean,
): T {
  if (isObstacleSafe(state) || isObstacleExpired(state)) {
    return { ...state, obstacleEvent: null, obstacleEventStartedAt: null };
  }

  if (state.obstacleEvent != null && state.obstacleEventStartedAt != null) {
    return state;
  }

  if (skipRandomActivation || Math.random() >= OBSTACLE_EVENT_CHANCE) {
    return { ...state, obstacleEvent: null, obstacleEventStartedAt: null };
  }

  return {
    ...state,
    obstacleEvent: Math.random() < 0.5 ? 'cat_nap' : 'coin_thief',
    obstacleEventStartedAt: new Date().toISOString(),
  };
}

function getCoinsPerTrip(state: RewardState, now = Date.now()) {
  return getActiveObstacleEvent(state, now) === 'coin_thief' ? THIEF_COINS_PER_TRIP : COINS_PER_TRIP;
}

export function getMaxAccumulationHours() {
  return MAX_ACCUMULATION_HOURS;
}

function isObstacleExpired(state: RewardState, now = Date.now()) {
  if (state.obstacleEvent == null || state.obstacleEventStartedAt == null) {
    return false;
  }

  return now - new Date(state.obstacleEventStartedAt).getTime() >= OBSTACLE_EVENT_DURATION_MS;
}
