import assert from 'node:assert/strict';
import {
  getDailyCheckInRewardAmount,
  getNextCheckInBonusLabel,
  isDailyCheckInAvailable,
} from '../src/check-in.ts';

assert.equal(getDailyCheckInRewardAmount(1), 30);
assert.equal(getDailyCheckInRewardAmount(3), 80);
assert.equal(getDailyCheckInRewardAmount(5), 110);
assert.equal(getDailyCheckInRewardAmount(7), 150);
assert.equal(getDailyCheckInRewardAmount(8), 30);
assert.equal(getDailyCheckInRewardAmount(14), 150);

assert.equal(isDailyCheckInAvailable({ lastCheckInDate: null }, '2026-07-19'), true);
assert.equal(isDailyCheckInAvailable({ lastCheckInDate: '2026-07-18' }, '2026-07-19'), true);
assert.equal(isDailyCheckInAvailable({ lastCheckInDate: '2026-07-19' }, '2026-07-19'), false);

assert.equal(getNextCheckInBonusLabel(1), '3일째 50닢 보너스');
assert.equal(getNextCheckInBonusLabel(3), '5일째 80닢 보너스');
assert.equal(getNextCheckInBonusLabel(5), '7일째 120닢 보너스');
assert.equal(getNextCheckInBonusLabel(7), '14일째 120닢 보너스');

console.log('reward check-in tests passed');
