import { isTestPromotionCode } from './promotion';
import { RewardedAdController, type RewardedAdOutcome } from './rewarded-ad';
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
const AD_SHOW_TIMEOUT_MS = 90_000;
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

const AD_RESTRICTED_STORAGE_PREFIX = 'money-jar:ad-restricted:';
const rewardedAdControllers = new Map<string, Promise<RewardedAdController | null>>();

function readAdRestrictedAt(adGroupId: string) {
  try {
    return localStorage.getItem(`${AD_RESTRICTED_STORAGE_PREFIX}${adGroupId}`);
  } catch {
    return null;
  }
}

function writeAdRestrictedAt(adGroupId: string, value: string | null) {
  try {
    if (value == null) {
      localStorage.removeItem(`${AD_RESTRICTED_STORAGE_PREFIX}${adGroupId}`);
    } else {
      localStorage.setItem(`${AD_RESTRICTED_STORAGE_PREFIX}${adGroupId}`, value);
    }
  } catch {
    // 저장하지 못해도 이번 실행 안에서는 controller가 상태를 들고 있다.
  }
}

/**
 * 보상형 광고 controller. SDK가 광고를 지원하지 않는 환경(일반 브라우저, 오래된 토스앱)이면 null.
 * 앱을 열 때 preload()를 불러 두면 1005(제한된 지면)를 버튼을 누르기 전에 알 수 있다.
 */
export function getRewardedAdController(adGroupId: string) {
  const cached = rewardedAdControllers.get(adGroupId);

  if (cached != null) {
    return cached;
  }

  const created = loadFramework().then((framework) => {
    const loadFullScreenAd = framework?.loadFullScreenAd;
    const showFullScreenAd = framework?.showFullScreenAd;

    // 브릿지가 없으면 isSupported()가 false 대신 예외를 던지므로 isSdkFunctionSupported로 감싼다.
    if (
      adGroupId.trim().length === 0 ||
      !isSdkFunctionSupported(loadFullScreenAd) ||
      !isSdkFunctionSupported(showFullScreenAd)
    ) {
      return null;
    }

    return new RewardedAdController({
      adGroupId,
      load: (params) => loadFullScreenAd(params),
      show: (params) => showFullScreenAd(params),
      now: () => Date.now(),
      setTimer: (fn, ms) => window.setTimeout(fn, ms),
      clearTimer: (id) => window.clearTimeout(id as number),
      readRestrictedAt: () => readAdRestrictedAt(adGroupId),
      writeRestrictedAt: (value) => writeAdRestrictedAt(adGroupId, value),
      showTimeoutMs: AD_SHOW_TIMEOUT_MS,
    });
  });

  rewardedAdControllers.set(adGroupId, created);
  return created;
}

/**
 * 보상형 광고를 띄운다. 보상은 outcome이 'earned'(userEarnedReward를 받음)일 때만 준다.
 * dismissed만 받고 userEarnedReward가 없으면 'not_earned'다.
 */
export async function showRewardedAd(adGroupId: string): Promise<{ outcome: RewardedAdOutcome; isMock: boolean }> {
  const controller = await getRewardedAdController(adGroupId);

  if (controller == null) {
    if (import.meta.env.DEV) {
      await wait(700);
      return { outcome: 'earned', isMock: true };
    }

    return { outcome: 'unavailable', isMock: false };
  }

  return { outcome: await controller.show(), isMock: false };
}

export type ShareLinkResult = { status: 'shared' | 'unavailable'; isMock: boolean };

/**
 * 공식 '미니앱 공유 링크'(Share.createLink)로 돈항아리 링크를 만들어 공유 시트(Share.sendMessage)로 보낸다.
 * 이 링크로 토스 밖에서 들어온 방문은 자연 유입으로 집계된다(콘솔 공지 2026-12-11).
 * 공유 시트는 사용자가 취소해도 resolve되므로 'shared'는 "시트를 열었다"는 뜻이다.
 */
export async function shareMiniAppLink(
  deepLink: string,
  message: (link: string) => string,
  ogImageUrl?: string,
): Promise<ShareLinkResult> {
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
      // ogImageUrl은 토스앱 Android 5.240.0, iOS 5.239.0 이상에서만 반영되고, 그 아래에서는 기본 미리보기로 나간다.
      Share?.createLink != null
        ? Share.createLink(ogImageUrl != null ? { path: deepLink, ogImageUrl } : { path: deepLink })
        : createLink(deepLink, ogImageUrl),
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
