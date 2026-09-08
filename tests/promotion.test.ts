import assert from 'node:assert/strict';
import {
  PROMOTION_SUSPENSION_STORAGE_KEY,
  createPromotionSuspension,
  describePromotionFailure,
  isPromotionSuspended,
  isTestPromotionCode,
  parsePromotionSuspension,
} from '../src/promotion.ts';

// 프로모션 자체가 죽은 코드는 지급을 중단시킨다.
for (const errorCode of ['4100', '4104', '4105', '4108', '4109']) {
  assert.equal(describePromotionFailure(errorCode).suspended, true, errorCode);
}

// 일시적·개별 실패는 프로모션을 중단시키지 않는다.
for (const errorCode of ['4110', '4112', '4113', '4114', '9999']) {
  assert.equal(describePromotionFailure(errorCode).suspended, false, errorCode);
}

assert.equal(describePromotionFailure('4105').title, '포인트 행사가 끝났어요');
assert.equal(describePromotionFailure('4105').description, '모은 복돈은 그대로 있으니 안심하세요.');
assert.equal(describePromotionFailure('4112').title, '오늘 준비된 포인트가 다 나갔어요');
assert.equal(describePromotionFailure(undefined, '알 수 없는 오류').description, '알 수 없는 오류');
assert.equal(describePromotionFailure(undefined).description, '잠시 뒤에 다시 해주세요.');

// 중단 기록은 어떤 프로모션 코드에서 났는지 함께 남긴다.
const suspension = createPromotionSuspension('LIVE_CODE_A', '4105', '2026-09-08T00:00:00.000Z');
assert.deepEqual(suspension, {
  promotionCode: 'LIVE_CODE_A',
  errorCode: '4105',
  suspendedAt: '2026-09-08T00:00:00.000Z',
});

// 같은 코드로는 계속 중단 상태다.
assert.equal(isPromotionSuspended(suspension, 'LIVE_CODE_A'), true);

// 새 프로모션 코드로 바꾸면 자동으로 재활성화된다.
assert.equal(isPromotionSuspended(suspension, 'LIVE_CODE_B'), false);
assert.equal(isPromotionSuspended(null, 'LIVE_CODE_A'), false);

// 저장·복원이 왕복한다.
assert.deepEqual(parsePromotionSuspension(JSON.stringify(suspension)), suspension);
assert.equal(parsePromotionSuspension(''), null);
assert.equal(parsePromotionSuspension(null), null);
assert.equal(parsePromotionSuspension('not json'), null);
assert.equal(parsePromotionSuspension('{"promotionCode":"A"}'), null);

// 테스트 프로모션 코드는 실제 코드 앞에 TEST_가 붙는다.
assert.equal(isTestPromotionCode('TEST_01M1ZANXDTGJ388KBVG7P7CNX5'), true);
assert.equal(isTestPromotionCode('  TEST_ABC  '), true);
assert.equal(isTestPromotionCode('01M1ZANXDTGJ388KBVG7P7CNX5'), false);
assert.equal(isTestPromotionCode('LIVE_TEST_CODE'), false);
assert.equal(isTestPromotionCode(''), false);

assert.equal(PROMOTION_SUSPENSION_STORAGE_KEY, 'money-jar:promotion-suspended');

console.log('promotion tests passed');
