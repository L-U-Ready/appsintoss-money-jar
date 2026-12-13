import {
  classifyFullScreenAdError,
  getAdRetryDelayMs,
  isAdRestrictionActive,
  type FullScreenAdFailure,
} from './ad-errors.ts';

/**
 * 보상형 광고 한 그룹을 미리 불러 두고, 실패 종류에 따라 숨기거나 간격을 두고 다시 불러온다.
 * SDK 함수와 타이머를 주입받아서 브라우저·SDK 없이 테스트할 수 있다.
 */

type Unregister = () => void;

type AdCallbacks = {
  options: { adGroupId: string };
  onEvent: (event: { type: string }) => void;
  onError: (error: unknown) => void;
};

export type RewardedAdStatus =
  /** 아직 아무것도 안 불렀다. */
  | 'idle'
  | 'loading'
  | 'ready'
  /** 재고 부족·오류 뒤 다음 로드를 기다린다. 이 동안은 광고 없이 진행한다. */
  | 'cooldown'
  /** 1005: 광고가 제한된 지면. 광고 버튼을 숨긴다. */
  | 'restricted';

export type RewardedAdOutcome =
  /** userEarnedReward를 받았다. 보상을 준다. */
  | 'earned'
  /** 광고를 보다가 닫았다. 보상을 주지 않는다. */
  | 'not_earned'
  /** 1005로 제한됐다. 광고 버튼을 숨기고 광고 없이 진행할 수 있다. */
  | 'restricted'
  /** 재고 부족·표시 실패·오류. 광고 없이 다음 단계로 넘어갈 수 있다. */
  | 'unavailable';

export type RewardedAdDeps = {
  adGroupId: string;
  load: (params: AdCallbacks) => Unregister | void;
  show: (params: AdCallbacks) => Unregister | void;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (id: unknown) => void;
  readRestrictedAt: () => string | null;
  writeRestrictedAt: (value: string | null) => void;
  /** 로드가 이 시간 안에 안 끝나면 실패로 본다. */
  loadTimeoutMs?: number;
  /** 사용자가 누른 순간 로딩 중이면 이만큼까지만 기다린다. */
  waitForLoadMs?: number;
  /** 광고를 띄운 뒤 닫힘 이벤트를 이만큼까지만 기다린다. */
  showTimeoutMs?: number;
};

export class RewardedAdController {
  private status: RewardedAdStatus = 'idle';
  private consecutiveFailures = 0;
  private retryTimer: unknown = null;
  private listeners = new Set<(status: RewardedAdStatus) => void>();
  private readonly deps: Required<RewardedAdDeps>;

  constructor(deps: RewardedAdDeps) {
    this.deps = {
      loadTimeoutMs: 15_000,
      waitForLoadMs: 8_000,
      showTimeoutMs: 90_000,
      ...deps,
    };

    const restrictedAt = this.deps.readRestrictedAt();

    if (isAdRestrictionActive(restrictedAt, this.deps.now())) {
      this.status = 'restricted';
    } else if (restrictedAt != null) {
      // 다시 확인할 때가 됐다. 이번 로드에서 또 1005면 다시 기록한다.
      this.deps.writeRestrictedAt(null);
    }
  }

  getStatus() {
    return this.status;
  }

  subscribe(listener: (status: RewardedAdStatus) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** 광고를 미리 불러 둔다. 이미 로딩 중이거나 준비됐거나, 제한·대기 중이면 아무것도 안 한다. */
  preload() {
    if (this.status !== 'idle') {
      return;
    }

    this.setStatus('loading');

    let settled = false;
    let unregister: Unregister | void = undefined;
    const finish = (failure: FullScreenAdFailure | null) => {
      if (settled) {
        return;
      }

      settled = true;
      this.deps.clearTimer(timeout);
      safeCall(unregister);

      if (failure == null) {
        this.consecutiveFailures = 0;
        this.setStatus('ready');
      } else {
        this.fail(failure);
      }
    };
    const timeout = this.deps.setTimer(() => finish('other'), this.deps.loadTimeoutMs);

    try {
      unregister = this.deps.load({
        options: { adGroupId: this.deps.adGroupId },
        onEvent: (event) => {
          if (event.type === 'loaded') {
            finish(null);
          }
        },
        onError: (error) => finish(classifyFullScreenAdError(error)),
      });
    } catch (error) {
      finish(classifyFullScreenAdError(error));
    }

    if (settled) {
      safeCall(unregister);
    }
  }

  /** 광고를 보여준다. 결과에 따라 보상을 줄지, 광고 없이 진행할지는 호출하는 쪽이 정한다. */
  async show(): Promise<RewardedAdOutcome> {
    if (this.status === 'idle') {
      this.preload();
    }

    if (this.status === 'loading') {
      await this.waitWhileLoading();
    }

    if (this.status === 'restricted') {
      return 'restricted';
    }

    if (this.status !== 'ready') {
      return 'unavailable';
    }

    // 한 번 띄운 광고는 다시 못 띄운다. 닫히면 다음 광고를 새로 불러온다.
    this.setStatus('idle');

    return new Promise<RewardedAdOutcome>((resolve) => {
      let earned = false;
      // 광고가 한 번이라도 화면에 떴는지. 뜬 뒤에 보상 없이 끝나면 '광고 없이 진행'이 아니라 not_earned다.
      let shown = false;
      let settled = false;
      let unregister: Unregister | void = undefined;
      const settle = (outcome: RewardedAdOutcome, failure: FullScreenAdFailure | null) => {
        if (settled) {
          return;
        }

        settled = true;
        this.deps.clearTimer(timeout);
        safeCall(unregister);

        if (failure != null) {
          this.fail(failure);
        } else {
          this.preload();
        }

        resolve(outcome);
      };
      const notEarnedOutcome = (): RewardedAdOutcome => (shown ? 'not_earned' : 'unavailable');
      const timeout = this.deps.setTimer(
        () => settle(earned ? 'earned' : notEarnedOutcome(), earned ? null : 'other'),
        this.deps.showTimeoutMs,
      );

      try {
        unregister = this.deps.show({
          options: { adGroupId: this.deps.adGroupId },
          onEvent: (event) => {
            if (event.type === 'show' || event.type === 'impression') {
              shown = true;
            }

            if (event.type === 'userEarnedReward') {
              earned = true;
            }

            if (event.type === 'dismissed') {
              settle(earned ? 'earned' : 'not_earned', null);
            }

            if (event.type === 'failedToShow') {
              settle(earned ? 'earned' : notEarnedOutcome(), 'failed_to_show');
            }
          },
          onError: (error) => {
            const failure = classifyFullScreenAdError(error);
            settle(
              earned ? 'earned' : shown ? 'not_earned' : failure === 'restricted' ? 'restricted' : 'unavailable',
              failure,
            );
          },
        });
      } catch (error) {
        const failure = classifyFullScreenAdError(error);
        settle(failure === 'restricted' ? 'restricted' : 'unavailable', failure);
      }

      if (settled) {
        safeCall(unregister);
      }
    });
  }

  dispose() {
    if (this.retryTimer != null) {
      this.deps.clearTimer(this.retryTimer);
      this.retryTimer = null;
    }

    this.listeners.clear();
  }

  private fail(failure: FullScreenAdFailure) {
    this.consecutiveFailures += 1;

    if (failure === 'restricted') {
      this.deps.writeRestrictedAt(new Date(this.deps.now()).toISOString());
      this.setStatus('restricted');
      return;
    }

    this.setStatus('cooldown');

    if (this.retryTimer != null) {
      this.deps.clearTimer(this.retryTimer);
    }

    this.retryTimer = this.deps.setTimer(() => {
      this.retryTimer = null;

      if (this.status === 'cooldown') {
        this.setStatus('idle');
        this.preload();
      }
    }, getAdRetryDelayMs(failure, this.consecutiveFailures));
  }

  private waitWhileLoading() {
    return new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) {
          return;
        }

        done = true;
        unsubscribe();
        this.deps.clearTimer(timer);
        resolve();
      };
      const unsubscribe = this.subscribe((status) => {
        if (status !== 'loading') {
          finish();
        }
      });
      const timer = this.deps.setTimer(finish, this.deps.waitForLoadMs);
    });
  }

  private setStatus(status: RewardedAdStatus) {
    if (this.status === status) {
      return;
    }

    this.status = status;
    [...this.listeners].forEach((listener) => listener(status));
  }
}

function safeCall(fn: Unregister | void) {
  try {
    fn?.();
  } catch {
    // 이미 해제된 구독이면 무시한다.
  }
}
