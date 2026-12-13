import assert from 'node:assert/strict';
import {
  areAdFeaturesVisible,
  getAdBlockedCopy,
  getRewardedAdMode,
  shouldProceedAfterAd,
} from '../src/ad-policy.ts';

// ---- 광고 모드
assert.equal(getRewardedAdMode(true, false), 'live');
assert.equal(getRewardedAdMode(true, true), 'live');
assert.equal(getRewardedAdMode(false, true), 'dev-skip');
assert.equal(getRewardedAdMode(false, false), 'off');

// ---- 광고 버튼 노출: 1005·미지원·ID 없음이면 출시 빌드에서 숨긴다.
assert.equal(areAdFeaturesVisible('live', 'ready', false), true);
assert.equal(areAdFeaturesVisible('live', 'cooldown', false), true);
assert.equal(areAdFeaturesVisible('live', null, false), true);
assert.equal(areAdFeaturesVisible('live', 'restricted', false), false);
assert.equal(areAdFeaturesVisible('live', 'restricted', true), false);
assert.equal(areAdFeaturesVisible('live', 'unsupported', false), false);
assert.equal(areAdFeaturesVisible('live', 'unsupported', true), true);
assert.equal(areAdFeaturesVisible('off', 'ready', false), false);
assert.equal(areAdFeaturesVisible('dev-skip', null, true), true);

// ---- 보상 조건: userEarnedReward(earned)만 보상한다. 닫으면(not_earned) 어떤 기능도 진행하지 않는다.
for (const allowWithoutAd of [true, false]) {
  assert.equal(shouldProceedAfterAd('earned', allowWithoutAd), true);
  assert.equal(shouldProceedAfterAd('not_earned', allowWithoutAd), false, '광고를 중간에 닫으면 보상하지 않는다');
}

// 광고를 띄울 수 없을 때(1005·재고 부족·표시 실패)는 진행에 꼭 필요한 기능만 광고 없이 넘어간다.
assert.equal(shouldProceedAfterAd('restricted', true), true);
assert.equal(shouldProceedAfterAd('unavailable', true), true);
assert.equal(shouldProceedAfterAd('restricted', false), false);
assert.equal(shouldProceedAfterAd('unavailable', false), false);

// ---- 안내 문구
assert.equal(getAdBlockedCopy('not_earned').title, '광고를 끝까지 보면 받을 수 있어요');
assert.equal(getAdBlockedCopy('unavailable').title, '지금은 광고를 볼 수 없어요');
assert.equal(getAdBlockedCopy('restricted').title, '지금은 광고를 볼 수 없어요');

console.log('ad policy tests passed');
