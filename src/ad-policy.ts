import type { RewardedAdOutcome } from './rewarded-ad';

/**
 * 보상형 광고 결과를 보고 보상·진행 여부를 정한다.
 *
 * - 보상은 userEarnedReward를 받은 경우(earned)에만 준다. 광고를 중간에 닫으면(not_earned)
 *   아무것도 바꾸지 않고 '끝까지 보면 받을 수 있어요'라고만 알려준다.
 * - 1005(제한된 지면)·재고 부족·표시 실패·오류처럼 광고를 띄울 수 없을 때는
 *   항아리 비우기·새 항아리·황금 동굴처럼 진행에 꼭 필요한 기능만 광고 없이 넘어간다
 *   (techchat 5355 광고 운영 정책: 광고 없이도 다음 단계로).
 * - 슈퍼 동전쥐·보초쥐처럼 광고가 곧 보상인 기능은 광고를 못 띄우면 아무것도 주지 않는다.
 */

export type RewardedAdMode =
  /** 광고 그룹 ID가 있다. 실제 보상형 광고를 띄운다. */
  | 'live'
  /** 개발 서버인데 광고 그룹 ID가 없다. 광고 없이 통과시키고 개발용 안내를 띄운다. */
  | 'dev-skip'
  /** 출시 빌드인데 광고 그룹 ID가 없다. 광고가 필요한 기능은 숨기거나 광고 없이 연다. */
  | 'off';

export function getRewardedAdMode(hasAdGroupId: boolean, isDev: boolean): RewardedAdMode {
  if (hasAdGroupId) {
    return 'live';
  }

  return isDev ? 'dev-skip' : 'off';
}

/**
 * 광고 버튼(슈퍼 동전쥐, 보초쥐, '광고 보고' 문구)을 보여줄지.
 * - 출시 빌드에서 광고 그룹 ID가 없으면 숨긴다.
 * - 1005(제한된 지면)를 받았으면 숨긴다.
 * - 토스앱이 광고를 지원하지 않으면 숨긴다(개발 서버는 mock 광고로 보여준다).
 */
export function areAdFeaturesVisible(adMode: RewardedAdMode, controllerStatus: string | null, isDev: boolean) {
  if (adMode === 'off') {
    return false;
  }

  if (adMode === 'dev-skip') {
    return true;
  }

  if (controllerStatus === 'restricted') {
    return false;
  }

  if (controllerStatus === 'unsupported') {
    return isDev;
  }

  return true;
}

/** 광고 결과를 보고 다음 단계로 넘어갈지. 사용자가 광고를 닫은 경우는 항상 막는다. */
export function shouldProceedAfterAd(outcome: RewardedAdOutcome, allowWithoutAd: boolean) {
  if (outcome === 'earned') {
    return true;
  }

  if (outcome === 'not_earned') {
    return false;
  }

  return allowWithoutAd;
}

/** 진행하지 못했을 때 보여줄 짧은 안내. */
export function getAdBlockedCopy(outcome: RewardedAdOutcome) {
  if (outcome === 'not_earned') {
    return { title: '광고를 끝까지 보면 받을 수 있어요', description: '다시 눌러 광고를 끝까지 봐 주세요.' };
  }

  return { title: '지금은 광고를 볼 수 없어요', description: '잠시 뒤에 다시 해 주세요.' };
}
