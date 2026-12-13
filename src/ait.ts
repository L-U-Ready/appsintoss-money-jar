import { isTestPromotionCode } from './promotion';
import { isSdkFunctionSupported } from './sdk-support';
import {
  createConversionEventLogParams,
  type ConversionEventName,
  type ConversionEventPayload,
} from './conversion-events';

type AnonymousKeyResult =
  | { type: 'HASH'; hash: string }
  | 'INVALID_CATEGORY'
  | 'ERROR'
  | undefined;

type FullScreenAdEvent =
  | { type: 'requested' }
  | { type: 'show' }
  | { type: 'impression' }
  | { type: 'clicked' }
  | { type: 'dismissed' }
  | { type: 'failedToShow' }
  | { type: 'loaded' }
  | { type: 'userEarnedReward'; data?: { unitType: string; unitAmount: number } };

type NotificationAgreementEvent =
  | { type: 'newAgreement' }
  | { type: 'alreadyAgreed' }
  | { type: 'agreementRejected' };

type PromotionRewardResult =
  | { key: string }
  | { errorCode: string; message: string }
  | 'ERROR'
  | undefined;

type PromotionRewardStatus =
  | { granted: true; key: string; isMock: boolean; isTest: boolean }
  | { granted: false; errorCode?: string; message: string; isMock: boolean; isTest: boolean };

const DEV_USER_HASH_KEY = 'money-jar:dev-user-hash';
const SDK_TIMEOUT_MS = 15_000;
const AD_SHOW_TIMEOUT_MS = 60_000;
let tossAdsInitializePromise: Promise<boolean> | null = null;
let frameworkPromise: Promise<Record<string, any> | null> | null = null;

async function loadFramework(): Promise<Record<string, any> | null> {
  if (frameworkPromise == null) {
    frameworkPromise = import('@apps-in-toss/web-framework').catch(() => null);
  }

  return frameworkPromise;
}

function getOrCreateDevUserHash() {
  const saved = localStorage.getItem(DEV_USER_HASH_KEY);
  if (saved != null) {
    return saved;
  }

  const hash = `local-${createId()}`;
  localStorage.setItem(DEV_USER_HASH_KEY, hash);
  return hash;
}

export async function getUserHash() {
  const framework = await loadFramework();
  const getAnonymousKey = framework?.getAnonymousKey;

  if (typeof getAnonymousKey !== 'function') {
    return getOrCreateDevUserHash();
  }

  const result = (await withTimeout(getAnonymousKey(), SDK_TIMEOUT_MS).catch(
    () => undefined,
  )) as AnonymousKeyResult;
  if (result && result !== 'INVALID_CATEGORY' && result !== 'ERROR') {
    return result.hash;
  }

  return getOrCreateDevUserHash();
}

export async function trackConversionEvent(
  eventName: ConversionEventName,
  params: ConversionEventPayload = {},
) {
  const framework = await loadFramework();
  const eventLog = framework?.eventLog;

  if (typeof eventLog !== 'function') {
    return;
  }

  await Promise.resolve(eventLog(createConversionEventLogParams(eventName, params))).catch(() => undefined);
}

export async function showRewardedAd(adGroupId: string) {
  const framework = await loadFramework();
  const loadFullScreenAd = framework?.loadFullScreenAd;
  const showFullScreenAd = framework?.showFullScreenAd;

  // Apps-in-Toss uses the same full-screen API for interstitial and rewarded ads.
  // The ad group determines the type; rewards are granted only after userEarnedReward.
  if (!isSdkFunctionSupported(loadFullScreenAd) || !isSdkFunctionSupported(showFullScreenAd)) {
    return getMockRewardedAdResult();
  }

  const loaded = await withTimeout(new Promise<void>((resolve, reject) => {
    const unregister = loadFullScreenAd({
      options: { adGroupId },
      onEvent: (event: FullScreenAdEvent) => {
        if (event.type === 'loaded') {
          unregister();
          resolve();
        }
      },
      onError: reject,
    });
  }), SDK_TIMEOUT_MS).then(
    () => true,
    () => false,
  );

  if (!loaded) {
    return getMockRewardedAdResult();
  }

  return withTimeout(new Promise<{ earned: boolean; isMock: boolean }>((resolve, reject) => {
    let settled = false;
    let unregister = () => {};
    const settle = (result: { earned: boolean; isMock: boolean }) => {
      if (settled) {
        return;
      }

      settled = true;
      unregister();
      resolve(result);
    };

    unregister = showFullScreenAd({
      options: { adGroupId },
      onEvent: (event: FullScreenAdEvent) => {
        if (event.type === 'userEarnedReward') {
          settle({ earned: true, isMock: false });
        }

        if (event.type === 'dismissed') {
          // Some Toss WebView builds do not deliver userEarnedReward reliably.
          // Treat a displayed-and-dismissed rewarded ad as completed unless it explicitly failed.
          settle({ earned: true, isMock: false });
        }

        if (event.type === 'failedToShow') {
          settle({ earned: false, isMock: false });
        }
      },
      onError: (error: unknown) => {
        settled = true;
        unregister();
        reject(error);
      },
    });
  }), AD_SHOW_TIMEOUT_MS).catch(getMockRewardedAdResult);
}

export type ShareLinkResult = { status: 'shared' | 'unavailable'; isMock: boolean };

/**
 * 공식 '미니앱 공유 링크'(Share.createLink)로 돈항아리 링크를 만들어 공유 시트(Share.sendMessage)로 보낸다.
 * 이 링크로 토스 밖에서 들어온 방문은 자연 유입으로 집계된다(콘솔 공지 2026-12-11).
 * 공유 시트는 사용자가 취소해도 resolve되므로 'shared'는 "시트를 열었다"는 뜻이다.
 */
export async function shareMiniAppLink(deepLink: string, message: (link: string) => string): Promise<ShareLinkResult> {
  const framework = await loadFramework();
  const Share = framework?.Share;
  const createLink = Share?.createLink ?? framework?.getTossShareLink;
  const sendMessage = Share?.sendMessage ?? framework?.share;

  if (typeof createLink !== 'function' || typeof sendMessage !== 'function') {
    if (import.meta.env.DEV) {
      await wait(300);
      return { status: 'shared', isMock: true };
    }

    return { status: 'unavailable', isMock: false };
  }

  try {
    const link = (await withTimeout(
      Share?.createLink != null ? Share.createLink({ path: deepLink }) : createLink(deepLink),
      SDK_TIMEOUT_MS,
    )) as string;

    if (typeof link !== 'string' || link.length === 0) {
      return { status: 'unavailable', isMock: false };
    }

    await sendMessage({ message: message(link) });
    return { status: 'shared', isMock: false };
  } catch {
    return { status: 'unavailable', isMock: false };
  }
}

/**
 * 앱인토스 리뷰 요청(Review.request). 토스가 피로도 정책으로 화면을 안 띄워도 정상 resolve되고,
 * 리뷰를 남겼는지는 알 수 없다. 그래서 결과에 따라 보상이나 화면 흐름을 바꾸지 않는다.
 */
export async function requestMiniAppReview(): Promise<'requested' | 'unsupported' | 'failed'> {
  const framework = await loadFramework();
  const request = framework?.Review?.request ?? framework?.requestReview;

  if (!isSdkFunctionSupported(request)) {
    return 'unsupported';
  }

  try {
    await withTimeout(Promise.resolve(request()), SDK_TIMEOUT_MS * 4);
    return 'requested';
  } catch {
    return 'failed';
  }
}

/** 같은 워크스페이스의 다른 미니앱을 intoss:// 딥링크로 연다(Device.openURL). */
export async function openMiniApp(deepLink: string) {
  const framework = await loadFramework();
  const openURL = framework?.Device?.openURL ?? framework?.openURL;

  if (typeof openURL !== 'function') {
    return false;
  }

  try {
    await openURL(deepLink);
    return true;
  } catch {
    return false;
  }
}

export async function requestRewardNotificationAgreement(templateCode: string) {
  const framework = await loadFramework();
  const requestNotificationAgreement = framework?.requestNotificationAgreement;

  if (templateCode.trim().length === 0 || typeof requestNotificationAgreement !== 'function') {
    return { status: 'unavailable' as const };
  }

  let unregister: (() => void) | undefined;

  return withTimeout(new Promise<{ status: 'new_agreement' | 'already_agreed' | 'rejected' }>((resolve, reject) => {
    unregister = requestNotificationAgreement({
      options: { templateCode },
      onEvent: (event: NotificationAgreementEvent) => {
        unregister?.();
        if (event.type === 'agreementRejected') {
          resolve({ status: 'rejected' });
          return;
        }

        resolve({ status: event.type === 'alreadyAgreed' ? 'already_agreed' : 'new_agreement' });
      },
      onError: (error: unknown) => {
        unregister?.();
        reject(error);
      },
    });
  }), SDK_TIMEOUT_MS * 3).catch(() => {
    unregister?.();
    return { status: 'unavailable' as const };
  });
}

export async function grantPromotionPoint(promotionCode: string, amount: number): Promise<PromotionRewardStatus> {
  const framework = await loadFramework();
  const grantPromotionReward = framework?.grantPromotionReward;

  const isTest = isTestPromotionCode(promotionCode);

  if (promotionCode.trim().length === 0 || amount <= 0 || !isSdkFunctionSupported(grantPromotionReward)) {
    if (import.meta.env.DEV) {
      await wait(400);
      return { granted: true, key: `local-promotion-${createId()}`, isMock: true, isTest };
    }

    return {
      granted: false,
      message:
        promotionCode.trim().length === 0
          ? '프로모션 코드가 설정되지 않았어요.'
          : '현재 토스앱 버전에서 프로모션 지급을 지원하지 않아요.',
      isMock: false,
      isTest,
    };
  }

  const result = (await withTimeout(grantPromotionReward({
    params: {
      promotionCode,
      amount,
    },
  }), SDK_TIMEOUT_MS).catch(() => 'ERROR')) as PromotionRewardResult;

  if (!result) {
    return { granted: false, message: '현재 토스앱 버전에서 프로모션 지급을 지원하지 않아요.', isMock: false, isTest };
  }

  if (result === 'ERROR') {
    return { granted: false, message: '토스 포인트 지급 중 오류가 발생했어요.', isMock: false, isTest };
  }

  if ('key' in result) {
    return { granted: true, key: result.key, isMock: false, isTest };
  }

  return {
    granted: false,
    errorCode: result.errorCode,
    message: result.message || '토스 포인트 지급에 실패했어요.',
    isMock: false,
    isTest,
  };
}

type BannerAdOptions = {
  variant: 'card' | 'expanded';
  onFallback?: () => void;
};

export async function attachBannerAd(adGroupId: string, element: HTMLElement, options: BannerAdOptions) {
  const framework = await loadFramework();
  const TossAds = framework?.TossAds;

  if (
    adGroupId.trim().length === 0 ||
    TossAds == null ||
    !isSdkFunctionSupported(TossAds.initialize) ||
    !isSdkFunctionSupported(TossAds.attachBanner)
  ) {
    options.onFallback?.();
    return null;
  }

  const initialized = await initializeTossAds(TossAds);
  if (!initialized) {
    options.onFallback?.();
    return null;
  }

  const attached = TossAds.attachBanner(adGroupId, element, {
    theme: 'auto',
    tone: 'blackAndWhite',
    variant: options.variant,
    callbacks: {
      onNoFill: options.onFallback,
      onAdFailedToRender: options.onFallback,
    },
  });

  return attached as { destroy: () => void };
}

function initializeTossAds(TossAds: any) {
  if (tossAdsInitializePromise != null) {
    return tossAdsInitializePromise;
  }

  tossAdsInitializePromise = new Promise<boolean>((resolve) => {
    TossAds.initialize({
      callbacks: {
        onInitialized: () => resolve(true),
        onInitializationFailed: () => resolve(false),
      },
    });
  });

  return tossAdsInitializePromise;
}

function wait(ms: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function getMockRewardedAdResult() {
  if (import.meta.env.DEV) {
    return wait(700).then(() => ({ earned: true, isMock: true }));
  }

  return { earned: false, isMock: false };
}

function createId() {
  return crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function withTimeout<T>(promise: Promise<T>, ms: number) {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('SDK_TIMEOUT')), ms);

    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}
