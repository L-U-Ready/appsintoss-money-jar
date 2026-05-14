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

const DEV_USER_HASH_KEY = 'money-jar:dev-user-hash';
const SDK_TIMEOUT_MS = 1200;
let tossAdsInitializePromise: Promise<boolean> | null = null;

async function loadFramework(): Promise<Record<string, any> | null> {
  try {
    return await import('@apps-in-toss/web-framework');
  } catch {
    return null;
  }
}

function getOrCreateDevUserHash() {
  const saved = localStorage.getItem(DEV_USER_HASH_KEY);
  if (saved != null) {
    return saved;
  }

  const hash = `local-${crypto.randomUUID()}`;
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

export async function showRewardedAd(adGroupId: string) {
  const framework = await loadFramework();
  const loadFullScreenAd = framework?.loadFullScreenAd;
  const showFullScreenAd = framework?.showFullScreenAd;

  if (
    typeof loadFullScreenAd !== 'function' ||
    typeof showFullScreenAd !== 'function' ||
    loadFullScreenAd.isSupported?.() === false ||
    showFullScreenAd.isSupported?.() === false
  ) {
    await wait(700);
    return { earned: true, isMock: true };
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
    return { earned: true, isMock: true };
  }

  return withTimeout(new Promise<{ earned: boolean; isMock: boolean }>((resolve, reject) => {
    let earned = false;
    const unregister = showFullScreenAd({
      options: { adGroupId },
      onEvent: (event: FullScreenAdEvent) => {
        if (event.type === 'userEarnedReward') {
          earned = true;
        }

        if (event.type === 'dismissed' || event.type === 'failedToShow') {
          unregister();
          resolve({ earned, isMock: false });
        }
      },
      onError: (error: unknown) => {
        unregister();
        reject(error);
      },
    });
  }), SDK_TIMEOUT_MS * 2).catch(() => ({ earned: true, isMock: true }));
}

export async function startFriendInvite(moduleId: string) {
  const framework = await loadFramework();
  const contactsViral = framework?.contactsViral;

  if (typeof contactsViral !== 'function') {
    await wait(500);
    return { amount: 300, unit: 'bokdon', isMock: true };
  }

  return withTimeout(new Promise<{ amount: number; unit: string; isMock: boolean }>((resolve, reject) => {
    const unregister = contactsViral({
      options: { moduleId },
      onEvent: (event: ContactsViralEvent) => {
        if (event.type === 'sendViral') {
          unregister?.();
          resolve({
            amount: event.data.rewardAmount,
            unit: event.data.rewardUnit,
            isMock: false,
          });
        }
      },
      onError: (error: unknown) => {
        unregister?.();
        reject(error);
      },
    });
  }), SDK_TIMEOUT_MS).catch(() => ({ amount: 300, unit: 'bokdon', isMock: true }));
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
