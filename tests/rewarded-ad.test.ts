import assert from 'node:assert/strict';
import {
  AD_RELOAD_AFTER_FAILED_SHOW_MS,
  AD_RESTRICTION_RECHECK_MS,
  AD_RETRY_BASE_MS,
  AD_RETRY_MAX_MS,
  classifyFullScreenAdError,
  getAdErrorCode,
  getAdRetryDelayMs,
  isAdRestrictionActive,
  isBannerRestricted,
} from '../src/ad-errors.ts';
import { RewardedAdController, type RewardedAdDeps } from '../src/rewarded-ad.ts';

// ---- 에러 분류 (techchat 5355 공지)
assert.equal(classifyFullScreenAdError({ code: 1005, message: 'restricted' }), 'restricted');
assert.equal(classifyFullScreenAdError({ code: '1005' }), 'restricted');
assert.equal(classifyFullScreenAdError(Object.assign(new Error('x'), { code: 1003 })), 'no_fill');
assert.equal(classifyFullScreenAdError(new Error('NO_AD')), 'no_fill');
assert.equal(classifyFullScreenAdError('NO_AD'), 'no_fill');
assert.equal(classifyFullScreenAdError(new Error('network')), 'other');
assert.equal(classifyFullScreenAdError(undefined), 'other');
assert.equal(getAdErrorCode({ error: { code: 1005 } }), 1005);
assert.equal(isBannerRestricted({ slotId: 's', adGroupId: 'g', error: { code: 1005, message: '' } }), true);
assert.equal(isBannerRestricted({ slotId: 's', adGroupId: 'g', error: { code: 2000, message: '' } }), false);

// ---- 재시도 간격: 짧은 간격으로 반복 요청하지 않는다.
assert.equal(getAdRetryDelayMs('no_fill', 1), AD_RETRY_BASE_MS);
assert.equal(getAdRetryDelayMs('no_fill', 2), AD_RETRY_BASE_MS * 2);
assert.equal(getAdRetryDelayMs('other', 3), AD_RETRY_BASE_MS * 4);
assert.equal(getAdRetryDelayMs('no_fill', 20), AD_RETRY_MAX_MS);
assert.equal(getAdRetryDelayMs('failed_to_show', 1), AD_RELOAD_AFTER_FAILED_SHOW_MS);
assert.equal(getAdRetryDelayMs('failed_to_show', 2), AD_RETRY_BASE_MS * 2);
assert.equal(getAdRetryDelayMs('restricted', 1), AD_RESTRICTION_RECHECK_MS);
assert.ok(getAdRetryDelayMs('no_fill', 1) >= 30_000);

assert.equal(isAdRestrictionActive(null, 0), false);
assert.equal(isAdRestrictionActive(new Date(0).toISOString(), AD_RESTRICTION_RECHECK_MS - 1), true);
assert.equal(isAdRestrictionActive(new Date(0).toISOString(), AD_RESTRICTION_RECHECK_MS), false);
assert.equal(isAdRestrictionActive('not a date', 0), false);

// ---- controller: 가짜 SDK와 가짜 타이머
type Handlers = { onEvent: (e: { type: string }) => void; onError: (e: unknown) => void };

function createHarness(options: { restrictedAt?: string | null } = {}) {
  let now = 1_000_000;
  let timerId = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const loads: Handlers[] = [];
  const shows: Handlers[] = [];
  let restrictedAt: string | null = options.restrictedAt ?? null;

  const deps: RewardedAdDeps = {
    adGroupId: 'ait.test',
    load: (params) => {
      loads.push(params);
      return () => undefined;
    },
    show: (params) => {
      shows.push(params);
      return () => undefined;
    },
    now: () => now,
    setTimer: (fn, ms) => {
      timerId += 1;
      timers.set(timerId, { at: now + ms, fn });
      return timerId;
    },
    clearTimer: (id) => {
      timers.delete(id as number);
    },
    readRestrictedAt: () => restrictedAt,
    writeRestrictedAt: (value) => {
      restrictedAt = value;
    },
  };

  const advance = (ms: number) => {
    const target = now + ms;
    for (;;) {
      const due = [...timers.entries()].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (due == null) {
        break;
      }
      timers.delete(due[0]);
      now = due[1].at;
      due[1].fn();
    }
    now = target;
  };

  return { deps, loads, shows, advance, getRestrictedAt: () => restrictedAt };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

// 1) 정상: 미리 로드 → 보상 → 닫힘 → earned, 다음 광고를 다시 로드
{
  const h = createHarness();
  const c = new RewardedAdController(h.deps);
  c.preload();
  assert.equal(c.getStatus(), 'loading');
  h.loads[0].onEvent({ type: 'loaded' });
  assert.equal(c.getStatus(), 'ready');
  const shown = c.show();
  await flush();
  h.shows[0].onEvent({ type: 'show' });
  h.shows[0].onEvent({ type: 'userEarnedReward' });
  h.shows[0].onEvent({ type: 'dismissed' });
  assert.equal(await shown, 'earned');
  assert.equal(h.loads.length, 2);
  assert.equal(c.getStatus(), 'loading');
}

// 2) 끝까지 안 보고 닫으면 not_earned (보상 없음)
{
  const h = createHarness();
  const c = new RewardedAdController(h.deps);
  c.preload();
  h.loads[0].onEvent({ type: 'loaded' });
  const shown = c.show();
  await flush();
  h.shows[0].onEvent({ type: 'dismissed' });
  assert.equal(await shown, 'not_earned');
}

// 3) 1005: restricted로 바뀌고 기록되며, 다시 로드하지 않는다. 다음 실행에서도 바로 숨는다.
{
  const h = createHarness();
  const c = new RewardedAdController(h.deps);
  const statuses: string[] = [];
  c.subscribe((s) => statuses.push(s));
  c.preload();
  h.loads[0].onError({ code: 1005 });
  assert.equal(c.getStatus(), 'restricted');
  assert.deepEqual(statuses, ['loading', 'restricted']);
  assert.notEqual(h.getRestrictedAt(), null);
  assert.equal(await c.show(), 'restricted');
  c.preload();
  h.advance(AD_RETRY_MAX_MS * 3);
  assert.equal(h.loads.length, 1, '1005 뒤에는 다시 요청하지 않는다');

  const next = new RewardedAdController({ ...h.deps });
  assert.equal(next.getStatus(), 'restricted');
}

// 4) 저장된 1005가 재확인 시간을 지났으면 기록을 지우고 다시 시도한다.
{
  const h = createHarness({ restrictedAt: new Date(1_000_000 - AD_RESTRICTION_RECHECK_MS).toISOString() });
  const c = new RewardedAdController(h.deps);
  assert.equal(c.getStatus(), 'idle');
  assert.equal(h.getRestrictedAt(), null);
}

// 5) 1003: 로딩을 풀고(cooldown) 간격을 두고 다시 로드한다. 그동안 show는 즉시 unavailable.
{
  const h = createHarness();
  const c = new RewardedAdController(h.deps);
  c.preload();
  h.loads[0].onError({ code: 1003 });
  assert.equal(c.getStatus(), 'cooldown');
  assert.equal(await c.show(), 'unavailable');
  h.advance(AD_RETRY_BASE_MS - 1);
  assert.equal(h.loads.length, 1, '30초 전에는 다시 요청하지 않는다');
  h.advance(1);
  assert.equal(h.loads.length, 2);
  h.loads[1].onError(new Error('NO_AD'));
  h.advance(AD_RETRY_BASE_MS * 2 - 1);
  assert.equal(h.loads.length, 2, '연속 실패하면 간격이 늘어난다');
  h.advance(1);
  assert.equal(h.loads.length, 3);
  h.loads[2].onEvent({ type: 'loaded' });
  assert.equal(c.getStatus(), 'ready');
}

// 6) failedToShow: 로딩을 풀고(unavailable) 잠깐 뒤 다음 광고를 로드한다.
{
  const h = createHarness();
  const c = new RewardedAdController(h.deps);
  c.preload();
  h.loads[0].onEvent({ type: 'loaded' });
  const shown = c.show();
  await flush();
  h.shows[0].onEvent({ type: 'failedToShow' });
  assert.equal(await shown, 'unavailable');
  assert.equal(c.getStatus(), 'cooldown');
  h.advance(AD_RELOAD_AFTER_FAILED_SHOW_MS);
  assert.equal(h.loads.length, 2);
}

// 7) show 중 1005 onError → restricted
{
  const h = createHarness();
  const c = new RewardedAdController(h.deps);
  c.preload();
  h.loads[0].onEvent({ type: 'loaded' });
  const shown = c.show();
  await flush();
  h.shows[0].onError({ code: 1005 });
  assert.equal(await shown, 'restricted');
  assert.equal(c.getStatus(), 'restricted');
}

// 8) 로드가 응답 없이 멈추면 타임아웃으로 풀리고, 누른 사용자는 오래 기다리지 않는다.
{
  const h = createHarness();
  const c = new RewardedAdController({ ...h.deps, loadTimeoutMs: 15_000, waitForLoadMs: 8_000 });
  c.preload();
  const shown = c.show();
  await flush();
  h.advance(8_000);
  assert.equal(await shown, 'unavailable');
  h.advance(7_000);
  assert.equal(c.getStatus(), 'cooldown');
}

// 9) 로딩 중에 누르면 로드가 끝날 때까지 기다렸다가 띄운다.
{
  const h = createHarness();
  const c = new RewardedAdController(h.deps);
  c.preload();
  const shown = c.show();
  await flush();
  h.loads[0].onEvent({ type: 'loaded' });
  await flush();
  assert.equal(h.shows.length, 1);
  h.shows[0].onEvent({ type: 'userEarnedReward' });
  h.shows[0].onEvent({ type: 'dismissed' });
  assert.equal(await shown, 'earned');
}

// 10) SDK 호출이 던져도 앱이 멈추지 않는다.
{
  const h = createHarness();
  const c = new RewardedAdController({
    ...h.deps,
    load: () => {
      throw new Error('not a constant handler');
    },
  });
  c.preload();
  assert.equal(c.getStatus(), 'cooldown');
  assert.equal(await c.show(), 'unavailable');
}

// 11) 광고가 뜬 뒤 userEarnedReward 없이 응답이 끊기면(타임아웃) not_earned. 광고 없이 진행으로 새지 않는다.
{
  const h = createHarness();
  const c = new RewardedAdController({ ...h.deps, showTimeoutMs: 90_000 });
  c.preload();
  h.loads[0].onEvent({ type: 'loaded' });
  const shown = c.show();
  await flush();
  h.shows[0].onEvent({ type: 'show' });
  h.shows[0].onEvent({ type: 'impression' });
  h.advance(90_000);
  assert.equal(await shown, 'not_earned');
}

// 12) 광고가 뜬 뒤 onError(1005 포함)가 와도 보상이 없으면 not_earned.
{
  const h = createHarness();
  const c = new RewardedAdController(h.deps);
  c.preload();
  h.loads[0].onEvent({ type: 'loaded' });
  const shown = c.show();
  await flush();
  h.shows[0].onEvent({ type: 'show' });
  h.shows[0].onError({ code: 1005 });
  assert.equal(await shown, 'not_earned');
  assert.equal(c.getStatus(), 'restricted');
}

// 13) 광고가 뜬 뒤 failedToShow가 와도 보상이 없으면 not_earned.
{
  const h = createHarness();
  const c = new RewardedAdController(h.deps);
  c.preload();
  h.loads[0].onEvent({ type: 'loaded' });
  const shown = c.show();
  await flush();
  h.shows[0].onEvent({ type: 'show' });
  h.shows[0].onEvent({ type: 'failedToShow' });
  assert.equal(await shown, 'not_earned');
}

// 14) 보상을 받은 뒤 닫힘 이벤트 없이 타임아웃이면 earned (이미 보상 조건을 채웠다).
{
  const h = createHarness();
  const c = new RewardedAdController({ ...h.deps, showTimeoutMs: 90_000 });
  c.preload();
  h.loads[0].onEvent({ type: 'loaded' });
  const shown = c.show();
  await flush();
  h.shows[0].onEvent({ type: 'show' });
  h.shows[0].onEvent({ type: 'userEarnedReward' });
  h.advance(90_000);
  assert.equal(await shown, 'earned');
}

// 15) dismissed만 오고 show 이벤트도 없었어도 보상은 없다.
{
  const h = createHarness();
  const c = new RewardedAdController(h.deps);
  c.preload();
  h.loads[0].onEvent({ type: 'loaded' });
  const shown = c.show();
  await flush();
  h.shows[0].onEvent({ type: 'requested' });
  h.shows[0].onEvent({ type: 'dismissed' });
  assert.equal(await shown, 'not_earned');
}

console.log('rewarded ad tests passed');
