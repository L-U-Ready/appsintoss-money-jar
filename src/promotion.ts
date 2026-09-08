export const PROMOTION_SUSPENSION_STORAGE_KEY = 'money-jar:promotion-suspended';

/**
 * 중단 상태를 영구히 붙잡아두지 않고 이만큼 지나면 한 번 더 시도한다.
 * 예산을 충전하거나 프로모션을 다시 실행해서 같은 코드가 되살아나는 경우가 있다.
 */
export const PROMOTION_RETRY_AFTER_MS = 6 * 60 * 60 * 1000;

export type PromotionSuspension = {
  promotionCode: string;
  errorCode: string;
  suspendedAt: string;
};

export type PromotionFailureDescription = {
  title: string;
  description: string;
  suspended: boolean;
};

const SUSPENDING_FAILURES: Record<string, { title: string; description: string }> = {
  '4100': { title: '포인트 지급 준비가 아직 안 됐어요', description: '모은 복돈은 그대로 있으니 안심하세요.' },
  '4104': { title: '포인트 지급이 잠시 멈췄어요', description: '모은 복돈은 그대로 있으니 안심하세요.' },
  '4105': { title: '포인트 행사가 끝났어요', description: '모은 복돈은 그대로 있으니 안심하세요.' },
  '4108': { title: '포인트 지급 준비가 아직 안 끝났어요', description: '모은 복돈은 그대로 있으니 안심하세요.' },
  '4109': { title: '아직 포인트 지급이 시작되지 않았어요', description: '모은 복돈은 그대로 있으니 안심하세요.' },
};

const TEMPORARY_FAILURES: Record<string, { title: string; description: string }> = {
  '4110': { title: '지금은 포인트를 받을 수 없어요', description: '잠시 뒤에 다시 해주세요.' },
  '4112': { title: '오늘 준비된 포인트가 다 나갔어요', description: '내일 다시 받아보세요. 모은 복돈은 그대로 있어요.' },
  '4113': { title: '이미 받은 포인트예요', description: '잠시 뒤에 다시 확인해 주세요.' },
  '4114': { title: '한 번에 받을 수 있는 양을 넘었어요', description: '잠시 뒤에 다시 해주세요.' },
};

export function describePromotionFailure(errorCode?: string, message?: string): PromotionFailureDescription {
  const code = errorCode?.trim() ?? '';
  const suspending = SUSPENDING_FAILURES[code];

  if (suspending != null) {
    return { ...suspending, suspended: true };
  }

  const temporary = TEMPORARY_FAILURES[code];

  if (temporary != null) {
    return { ...temporary, suspended: false };
  }

  return {
    title: '토스 포인트를 지급하지 못했어요',
    description: message?.trim() !== '' && message != null ? message : '잠시 뒤에 다시 해주세요.',
    suspended: false,
  };
}

export function createPromotionSuspension(
  promotionCode: string,
  errorCode: string,
  suspendedAt: string,
): PromotionSuspension {
  return { promotionCode, errorCode, suspendedAt };
}

export function parsePromotionSuspension(raw: string | null): PromotionSuspension | null {
  if (raw == null || raw.trim().length === 0) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw);

    if (
      typeof parsed?.promotionCode !== 'string' ||
      typeof parsed?.errorCode !== 'string' ||
      typeof parsed?.suspendedAt !== 'string'
    ) {
      return null;
    }

    return {
      promotionCode: parsed.promotionCode,
      errorCode: parsed.errorCode,
      suspendedAt: parsed.suspendedAt,
    };
  } catch {
    return null;
  }
}

export function isPromotionSuspended(
  suspension: PromotionSuspension | null,
  promotionCode: string,
  now: number = Date.now(),
) {
  if (suspension == null || suspension.promotionCode !== promotionCode) {
    return false;
  }

  const suspendedAt = Date.parse(suspension.suspendedAt);

  if (!Number.isFinite(suspendedAt)) {
    return false;
  }

  return now - suspendedAt < PROMOTION_RETRY_AFTER_MS;
}

/**
 * 테스트 프로모션 코드는 실제 코드 앞에 `TEST_`가 붙는다.
 * 테스트 코드로 지급하면 포인트가 차감되지도, 실제로 지급되지도 않는다.
 */
export function isTestPromotionCode(promotionCode: string) {
  return promotionCode.trim().startsWith('TEST_');
}
