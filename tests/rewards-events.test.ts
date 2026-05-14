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
  obstacleSafeUntil: null,
  lastClaimedAt: new Date(now - 10 * 60 * 1000).toISOString(),
};

const catState = resolveObstacleEventForTest(baseState, 'cat_nap', now);
const thiefState = resolveObstacleEventForTest(baseState, 'coin_thief', now);

assert.equal(getActiveObstacleEvent(catState), 'cat_nap');
assert.equal(getActiveObstacleEvent(thiefState), 'coin_thief');
assert.notEqual(getActiveObstacleEvent(catState), getActiveObstacleEvent(thiefState));

assert.equal(getPendingCoins(baseState, now), 6);
assert.equal(getPendingCoins(catState, now), 3);
assert.equal(getPendingCoins(thiefState, now), 4);

console.log('reward event tests passed');
