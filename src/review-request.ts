// 리뷰 요청(Review.request) 노출 규칙.
// 토스가 자체 피로도 정책으로 한 번 더 거르지만, 앱에서도 자주 부르지 않는다.

export const REVIEW_REQUEST_STORAGE_KEY = 'money-jar:review-requested-at';
export const REVIEW_REQUEST_COOLDOWN_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export type ReviewMoment = {
  /** 이번 실행(세션)에서 이미 요청했는지. 문서: 같은 세션 안에서 반복 호출하지 말 것. */
  requestedThisSession: boolean;
  /** 마지막으로 요청한 시각(ISO). 저장값이 없거나 깨졌으면 null. */
  lastRequestedAt: string | null;
  /** 항아리를 비우다 깨져서 아쉬운 순간이면 요청하지 않는다. */
  jarBroke: boolean;
  now: number;
};

export function shouldRequestReview(moment: ReviewMoment) {
  if (moment.requestedThisSession || moment.jarBroke) {
    return false;
  }

  const last = moment.lastRequestedAt == null ? Number.NaN : new Date(moment.lastRequestedAt).getTime();
  if (Number.isNaN(last)) {
    return true;
  }

  return moment.now - last >= REVIEW_REQUEST_COOLDOWN_DAYS * DAY_MS;
}

export function parseReviewRequestedAt(raw: string | null | undefined) {
  if (raw == null || raw.trim().length === 0) {
    return null;
  }

  return Number.isNaN(new Date(raw).getTime()) ? null : raw;
}
