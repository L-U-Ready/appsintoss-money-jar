/**
 * 인앱 광고 에러 분류와 재시도 간격.
 *
 * 2026-12-26 광고 운영 정책 시행 공지(techchat 5355) 기준:
 * - 전면형·보상형
 *   - 1003 광고 재고 부족: 로딩을 풀고 간격을 두고 다시 로드
 *   - 1005 광고가 제한된 지면: 광고 버튼을 숨김
 *   - failedToShow: 로딩을 풀고 다음 광고를 다시 로드
 *   - 그 외 onError: 로딩을 풀고 광고 없이도 다음 단계로
 *   - 에러 코드는 WebView SDK 3.0.0+, 토스앱 5.287.0+에서 온다. 그 밖의 Android에서는
 *     1003과 1005 모두 NO_AD 메시지로 올 수 있다 (구분할 수 없으니 재고 부족처럼 다룬다).
 * - 배너: onInitializationFailed, onNoFill, onAdFailedToRender(1005 포함)면 광고 영역을 숨김
 * - 실패한 광고를 짧은 간격으로 반복 요청하지 않는다.
 */

export const AD_RESTRICTED_CODE = 1005;
export const AD_NO_FILL_CODE = 1003;

export type FullScreenAdFailure = 'restricted' | 'no_fill' | 'failed_to_show' | 'other';

/** 처음 실패한 뒤 다시 로드하기까지 기다리는 시간. 실패가 이어지면 두 배씩 늘린다. */
export const AD_RETRY_BASE_MS = 30_000;
/** 재시도 간격 상한. */
export const AD_RETRY_MAX_MS = 10 * 60_000;
/** failedToShow 뒤 다음 광고를 로드하기 전 잠깐 쉬는 시간. */
export const AD_RELOAD_AFTER_FAILED_SHOW_MS = 3_000;
/** 1005로 제한된 지면을 다시 확인해 보기까지의 시간. 자연 유입 500명을 채우면 다시 열린다. */
export const AD_RESTRICTION_RECHECK_MS = 6 * 60 * 60_000;

export function getAdErrorCode(error: unknown): number | null {
  if (error == null || typeof error !== 'object') {
    return null;
  }

  const raw = (error as { code?: unknown }).code ?? (error as { error?: { code?: unknown } }).error?.code;
  const code = typeof raw === 'string' ? Number(raw) : raw;
  return typeof code === 'number' && Number.isFinite(code) ? code : null;
}

function getAdErrorMessage(error: unknown) {
  if (typeof error === 'string') {
    return error;
  }

  if (error != null && typeof error === 'object') {
    const message = (error as { message?: unknown }).message;
    return typeof message === 'string' ? message : '';
  }

  return '';
}

export function classifyFullScreenAdError(error: unknown): FullScreenAdFailure {
  const code = getAdErrorCode(error);

  if (code === AD_RESTRICTED_CODE) {
    return 'restricted';
  }

  if (code === AD_NO_FILL_CODE || /NO_AD/i.test(getAdErrorMessage(error))) {
    return 'no_fill';
  }

  return 'other';
}

export function isBannerRestricted(payload: unknown) {
  return getAdErrorCode(payload) === AD_RESTRICTED_CODE;
}

/** 연속 실패 횟수(1부터)에 따른 다음 로드까지 대기 시간. */
export function getAdRetryDelayMs(failure: FullScreenAdFailure, consecutiveFailures: number) {
  if (failure === 'restricted') {
    return AD_RESTRICTION_RECHECK_MS;
  }

  if (failure === 'failed_to_show' && consecutiveFailures <= 1) {
    return AD_RELOAD_AFTER_FAILED_SHOW_MS;
  }

  const exponent = Math.max(consecutiveFailures - 1, 0);
  return Math.min(AD_RETRY_BASE_MS * 2 ** exponent, AD_RETRY_MAX_MS);
}

/** 저장된 1005 기록이 아직 유효한지. 기록을 읽을 수 없으면 다시 확인해 본다. */
export function isAdRestrictionActive(restrictedAt: string | null, now: number) {
  if (restrictedAt == null) {
    return false;
  }

  const at = Date.parse(restrictedAt);
  return Number.isFinite(at) && now - at < AD_RESTRICTION_RECHECK_MS;
}
