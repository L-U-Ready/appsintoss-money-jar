import assert from 'node:assert/strict';
import {
  dismissHomeShortcut,
  getShareOgImageUrl,
  hasUsedCoreFeature,
  markHomeShortcutShown,
  markNotificationAgreed,
  NOTIFICATION_PROMPT_SNOOZE_DAYS,
  parseHomeShortcutPromptState,
  parseNotificationPromptState,
  shouldOfferHomeShortcut,
  shouldShowNotificationPrompt,
  snoozeNotificationPrompt,
} from '../src/growth-prompts.ts';

const DAY = 24 * 60 * 60 * 1000;
const today = '2026-12-17';
const tomorrow = '2026-12-18';
const now = new Date('2026-12-17T10:00:00+09:00').getTime();

// 핵심 기능을 써 봤는지: 적립 내역이 있으면 써 본 것이다.
assert.equal(hasUsedCoreFeature([]), false);
assert.equal(hasUsedCoreFeature([{ reason: 'claim' }]), true);

// --- 홈 화면 바로가기 안내 ---
const fresh = parseHomeShortcutPromptState(null);
assert.deepEqual(fresh, { dismissed: false, lastShownDate: null });
assert.deepEqual(parseHomeShortcutPromptState('garbage'), fresh);
assert.deepEqual(parseHomeShortcutPromptState(''), fresh);

// 앱을 열자마자(결과를 보기 전)는 띄우지 않는다.
assert.equal(shouldOfferHomeShortcut(fresh, today, false), false);
// 복돈을 받은 직후에는 띄운다.
assert.equal(shouldOfferHomeShortcut(fresh, today, true), true);

// 같은 날 두 번은 띄우지 않는다.
const shownToday = markHomeShortcutShown(fresh, today);
assert.equal(shouldOfferHomeShortcut(shownToday, today, true), false);
// 닫지 않고 지나쳤으면 다음 날 다시 띄울 수 있다.
assert.equal(shouldOfferHomeShortcut(shownToday, tomorrow, true), true);

// 닫으면 다시 띄우지 않는다.
const dismissed = dismissHomeShortcut(shownToday);
assert.equal(shouldOfferHomeShortcut(dismissed, tomorrow, true), false);
// 저장했다 다시 읽어도 닫은 상태가 유지된다.
assert.equal(shouldOfferHomeShortcut(parseHomeShortcutPromptState(JSON.stringify(dismissed)), tomorrow, true), false);

// --- 기능성 알림 동의 카드 ---
const noPrompt = parseNotificationPromptState(null);
assert.deepEqual(noPrompt, { agreed: false, snoozedUntil: null });
assert.deepEqual(parseNotificationPromptState('{"snoozedUntil":"not-a-date"}'), noPrompt);

// 템플릿 코드가 없으면 숨긴다.
assert.equal(shouldShowNotificationPrompt({ templateReady: false, usedCoreFeature: true, prompt: noPrompt, now }), false);
// 앱을 써 보기 전에는 동의를 받지 않는다.
assert.equal(shouldShowNotificationPrompt({ templateReady: true, usedCoreFeature: false, prompt: noPrompt, now }), false);
// 써 본 뒤에는 보여준다.
assert.equal(shouldShowNotificationPrompt({ templateReady: true, usedCoreFeature: true, prompt: noPrompt, now }), true);

// 닫거나 거절하면 7일 동안 숨긴다.
assert.equal(NOTIFICATION_PROMPT_SNOOZE_DAYS, 7);
const snoozed = snoozeNotificationPrompt(noPrompt, now);
assert.equal(shouldShowNotificationPrompt({ templateReady: true, usedCoreFeature: true, prompt: snoozed, now: now + 6 * DAY }), false);
assert.equal(shouldShowNotificationPrompt({ templateReady: true, usedCoreFeature: true, prompt: snoozed, now: now + 7 * DAY }), true);

// 동의했으면 다시 띄우지 않는다.
const agreed = parseNotificationPromptState(JSON.stringify(markNotificationAgreed(snoozed)));
assert.equal(agreed.agreed, true);
assert.equal(shouldShowNotificationPrompt({ templateReady: true, usedCoreFeature: true, prompt: agreed, now: now + 30 * DAY }), false);

// --- 공유 링크 OG 이미지 URL ---
assert.equal(getShareOgImageUrl('https://example.com/og.png'), 'https://example.com/og.png');
assert.equal(getShareOgImageUrl('  https://example.com/og.png  '), 'https://example.com/og.png');
assert.equal(getShareOgImageUrl('http://example.com/og.png'), undefined);
assert.equal(getShareOgImageUrl('/og/money-jar-og.png'), undefined);
assert.equal(getShareOgImageUrl(''), undefined);
assert.equal(getShareOgImageUrl(undefined), undefined);

console.log('growth prompt tests passed');
