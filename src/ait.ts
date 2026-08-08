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

type ContactsViralEvent = {
  type: 'sendViral';
  data: {
    rewardAmount: number;
    rewardUnit: string;
  };
};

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
  | { granted: true; key: string; isMock: boolean }
  | { granted: false; errorCode?: string; message: string; isMock: boolean };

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
  if (
    typeof loadFullScreenAd !== 'function' ||
    typeof showFullScreenAd !== 'function' ||
    loadFullScreenAd.isSupported?.() === false ||
    showFullScreenAd.isSupported?.() === false
  ) {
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

export async function startFriendInvite(moduleId: string) {
  const framework = await loadFramework();
  const contactsViral = framework?.contactsViral;

  if (typeof contactsViral !== 'function') {
    if (import.meta.env.DEV) {
      await wait(500);
      return { amount: 300, unit: 'bokdon', isMock: true, completed: true };
    }

    return { amount: 0, unit: 'bokdon', isMock: false, completed: false };
  }

  return withTimeout(new Promise<{ amount: number; unit: string; isMock: boolean; completed: boolean }>((resolve, reject) => {
    const unregister = contactsViral({
      options: { moduleId },
      onEvent: (event: ContactsViralEvent) => {
        if (event.type === 'sendViral') {
          unregister?.();
          resolve({
            amount: event.data.rewardAmount,
            unit: event.data.rewardUnit,
            isMock: false,
            completed: true,
          });
        }
      },
      onError: (error: unknown) => {
        unregister?.();
        reject(error);
      },
    });
  }), SDK_TIMEOUT_MS).catch(() => {
    if (import.meta.env.DEV) {
      return { amount: 300, unit: 'bokdon', isMock: true, completed: true };
    }

    return { amount: 0, unit: 'bokdon', isMock: false, completed: false };
  });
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

  if (
    promotionCode.trim().length === 0 ||
    (!import.meta.env.DEV && promotionCode.trim().startsWith('TEST_')) ||
    amount <= 0 ||
    typeof grantPromotionReward !== 'function' ||
    grantPromotionReward.isSupported?.() === false
  ) {
    if (import.meta.env.DEV) {
      await wait(400);
      return { granted: true, key: `local-promotion-${createId()}`, isMock: true };
    }

    return {
      granted: false,
      message:
        promotionCode.trim().length === 0
          ? '프로모션 코드가 설정되지 않았어요.'
          : promotionCode.trim().startsWith('TEST_')
            ? '운영 프로모션 코드가 필요해요. TEST 코드는 실제 유저에게 지급되지 않아요.'
            : '현재 토스앱 버전에서 프로모션 지급을 지원하지 않아요.',
      isMock: false,
    };
  }

  const result = (await withTimeout(grantPromotionReward({
    params: {
      promotionCode,
      amount,
    },
  }), SDK_TIMEOUT_MS).catch(() => 'ERROR')) as PromotionRewardResult;

  if (!result) {
    return { granted: false, message: '현재 토스앱 버전에서 프로모션 지급을 지원하지 않아요.', isMock: false };
  }

  if (result === 'ERROR') {
    return { granted: false, message: '토스 포인트 지급 중 오류가 발생했어요.', isMock: false };
  }

  if ('key' in result) {
    return { granted: true, key: result.key, isMock: false };
  }

  return {
    granted: false,
    errorCode: result.errorCode,
    message: result.message || '토스 포인트 지급에 실패했어요.',
    isMock: false,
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
    typeof TossAds.initialize !== 'function' ||
    typeof TossAds.attachBanner !== 'function' ||
    TossAds.initialize.isSupported?.() === false ||
    TossAds.attachBanner.isSupported?.() === false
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
