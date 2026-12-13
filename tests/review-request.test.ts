import assert from 'node:assert/strict';
import {
  parseReviewRequestedAt,
  REVIEW_REQUEST_COOLDOWN_DAYS,
  shouldRequestReview,
} from '../src/review-request.ts';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-13T10:00:00+09:00').getTime();

assert.equal(REVIEW_REQUEST_COOLDOWN_DAYS, 30);

// 처음 항아리를 비웠을 때는 부탁한다.
assert.equal(shouldRequestReview({ requestedThisSession: false, lastRequestedAt: null, jarBroke: false, now }), true);

// 같은 실행 중에는 다시 부탁하지 않는다.
assert.equal(shouldRequestReview({ requestedThisSession: true, lastRequestedAt: null, jarBroke: false, now }), false);

// 항아리가 깨져 아쉬운 순간에는 부탁하지 않는다.
assert.equal(shouldRequestReview({ requestedThisSession: false, lastRequestedAt: null, jarBroke: true, now }), false);

// 30일이 지나기 전에는 다시 부탁하지 않는다.
const recent = new Date(now - 29 * DAY).toISOString();
assert.equal(shouldRequestReview({ requestedThisSession: false, lastRequestedAt: recent, jarBroke: false, now }), false);

// 30일이 지나면 다시 부탁할 수 있다.
const old = new Date(now - 30 * DAY).toISOString();
assert.equal(shouldRequestReview({ requestedThisSession: false, lastRequestedAt: old, jarBroke: false, now }), true);

// 저장값이 비었거나 깨졌으면 기록이 없는 것으로 본다.
assert.equal(parseReviewRequestedAt(null), null);
assert.equal(parseReviewRequestedAt(''), null);
assert.equal(parseReviewRequestedAt('not-a-date'), null);
assert.equal(parseReviewRequestedAt(recent), recent);
assert.equal(
  shouldRequestReview({ requestedThisSession: false, lastRequestedAt: parseReviewRequestedAt('garbage'), jarBroke: false, now }),
  true,
);

console.log('review request tests passed');
