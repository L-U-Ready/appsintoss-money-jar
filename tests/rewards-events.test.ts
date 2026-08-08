import assert from 'node:assert/strict';
import {
  getActiveObstacleEvent,
  getPendingCoins,
  resolveObstacleEventForTest,
  type RewardState,
} from '../src/reward-events.ts';

const now = new Date('2026-05-14T00:10:00.000Z').getTime();
const baseState: RewardState = {
  obstacleEvent: null,
  obstacleEventStartedAt: null,
  obstacleSafeUntil: null,
  lastClaimedAt: new Date(now - 10 * 60 * 1000).toISOString(),
};

const catState = resolveObstacleEventForTest(baseState, 'cat_nap', now);
const thiefState = resolveObstacleEventForTest(baseState, 'coin_thief', now);

assert.equal(getActiveObstacleEvent(catState, now), 'cat_nap');
assert.equal(getActiveObstacleEvent(thiefState, now), 'coin_thief');
assert.notEqual(getActiveObstacleEvent(catState, now), getActiveObstacleEvent(thiefState, now));

assert.equal(getPendingCoins(baseState, now), 10);
assert.equal(getPendingCoins(catState, now), 5);
assert.equal(getPendingCoins(thiefState, now), 6);

const expiredThiefState: RewardState = {
  ...thiefState,
  obstacleEventStartedAt: new Date(now - 31 * 60 * 1000).toISOString(),
};

assert.equal(getActiveObstacleEvent(expiredThiefState, now), null);
assert.equal(getPendingCoins(expiredThiefState, now), 10);

console.log('reward event tests passed');
