import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  BellRing,
  CalendarCheck,
  Cat,
  Coins,
  Gift,
  HelpCircle,
  ExternalLink,
  History,
  Smartphone,
  Share2,
  ShieldCheck,
  Timer,
  Vault,
  X,
  Zap,
} from 'lucide-react';
import { Button } from '@toss/tds-mobile';
import {
  areAdFeaturesVisible,
  getAdBlockedCopy,
  getRewardedAdMode,
  shouldProceedAfterAd,
} from './ad-policy';
import {
  attachBannerAd,
  getRewardedAdController,
  getUserHash,
  grantPromotionPoint,
  openMiniApp,
  requestMiniAppReview,
  requestRewardNotificationAgreement,
  shareMiniAppLink,
  showRewardedAd,
  trackConversionEvent,
} from './ait';
import {
  BANNER_AD_GROUP_ID,
  FEED_AD_GROUP_ID,
  hasBannerAdGroupId,
  hasFeedAdGroupId,
  hasNotificationTemplateCode,
  hasPromotionCode,
  hasRewardedAdGroupId,
  NOTIFICATION_TEMPLATE_CODE,
  PROMOTION_CODE,
  PROMOTION_REWARD_AMOUNT,
  REWARDED_AD_GROUP_ID,
  SHARE_OG_IMAGE_URL,
} from './config';
import {
  dismissHomeShortcut,
  getShareOgImageUrl,
  hasUsedCoreFeature,
  HOME_SHORTCUT_PROMPT_STORAGE_KEY,
  markHomeShortcutShown,
  markNotificationAgreed,
  NOTIFICATION_PROMPT_STORAGE_KEY,
  NotificationPromptState,
  parseHomeShortcutPromptState,
  parseNotificationPromptState,
  shouldOfferHomeShortcut,
  shouldShowNotificationPrompt,
  snoozeNotificationPrompt,
} from './growth-prompts';
import type { RewardedAdStatus } from './rewarded-ad';
import { getJarProgressReachedEventKey, getJarProgressReachedStorageKey } from './conversion-events';
import {
  FRIEND_INVITE_DAILY_LIMIT,
  FRIEND_INVITE_REWARD,
  FRIEND_INVITE_TOTAL_LIMIT,
  getFriendInviteStatus,
} from './friend-invite';
import {
  getMiniAppDeepLink,
  getPromotableMiniApps,
  OTHER_MINI_APPS,
  OtherMiniApp,
  SELF_APP_NAME,
} from './other-apps';
import {
  parseReviewRequestedAt,
  REVIEW_REQUEST_STORAGE_KEY,
  shouldRequestReview,
} from './review-request';
import { formatProtectionRemaining, getVisitMissionStatus, VisitMissionStatus } from './visit-mission';
import {
  createPromotionSuspension,
  describePromotionFailure,
  isPromotionSuspended,
  parsePromotionSuspension,
  PROMOTION_SUSPENSION_STORAGE_KEY,
  PromotionSuspension,
} from './promotion';
import {
  claimAccumulatedCoins,
  claimDailyCheckIn,
  clearObstacleEvent,
  cancelVisitMissionReward,
  completeVisitMissionReward,
  completeJar,
  getCoinDropIntervalMs,
  getCurrentLevel,
  getCurrentObstacleEvent,
  getGoldenJarCoins,
  getJarProgress,
  getDailyCheckInRewardAmount,
  getJarRepairRemainingMs,
  getNextCoinRemainingMs,
  getPendingCoins,
  getRewardMaxAccumulationHours,
  getNextCheckInBonusLabel,
  getSuperMouseBonus,
  getTodayKey,
  grantFriendInviteReward,
  grantReward,
  startVisitMissionReward,
  isJarBroken,
  isJarRepairReady,
  isDailyCheckInAvailable,
  isObstacleProtectionActive,
  loadRewardState,
  recordPromotionPointReward,
  repairJar,
  RewardState,
} from './rewards';
import { getPersistedValue, setPersistedValue } from './storage';

const isDev = import.meta.env.DEV;
const rewardedAdMode = getRewardedAdMode(hasRewardedAdGroupId(), isDev);

type Toast = {
  title: string;
  description: string;
};

type RewardEvent = {
  type: 'super' | 'golden' | 'exchange' | 'guard';
  title: string;
  description: string;
  amount?: number;
  /** 확인을 누른 뒤 리뷰를 부탁해도 되는 만족 순간인지(항아리를 비워 포인트를 받은 직후). */
  reviewMoment?: boolean;
};

const OTHER_APPS = getPromotableMiniApps(OTHER_MINI_APPS);
const SHARE_OG_IMAGE = getShareOgImageUrl(SHARE_OG_IMAGE_URL);

function getInviteMessage(link: string) {
  return `토스 '돈항아리'에서 동전쥐가 모아 오는 복돈을 같이 모아봐요.\n아래 링크를 누르면 바로 열려요.\n${link}`;
}

export default function App() {
  const [state, setState] = useState<RewardState | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [goldenJarPreviewCoins, setGoldenJarPreviewCoins] = useState<number | null>(null);
  const [goldenCaveOpen, setGoldenCaveOpen] = useState(false);
  const [goldenCaveSearching, setGoldenCaveSearching] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [rewardEvent, setRewardEvent] = useState<RewardEvent | null>(null);
  const [promotionSuspension, setPromotionSuspension] = useState<PromotionSuspension | null>(null);
  const [now, setNow] = useState(Date.now());
  const [adStatus, setAdStatus] = useState<RewardedAdStatus | 'unsupported' | null>(null);
  const [guardArrived, setGuardArrived] = useState(false);
  /** 홈 화면 바로가기 안내 카드(복돈을 받은 직후에만 뜬다). */
  const [homeShortcutOpen, setHomeShortcutOpen] = useState(false);
  /** 알림 동의 카드 기록. 불러오기 전(null)에는 카드를 띄우지 않는다. */
  const [notificationPrompt, setNotificationPrompt] = useState<NotificationPromptState | null>(null);
  const stateRef = useRef<RewardState | null>(null);
  stateRef.current = state;
  /** 방문 미션으로 다른 앱을 연 뒤 이 화면이 가려졌는지(돌아온 것을 알아채기 위해). */
  const leftForVisitMissionRef = useRef(false);
  const loadedUserRef = useRef(false);
  const trackedJarProgressReachedRef = useRef<string | null>(null);
  const reviewRequestedThisSessionRef = useRef(false);

  useEffect(() => {
    if (loadedUserRef.current) {
      return;
    }

    loadedUserRef.current = true;
    getUserHash().then(async (userHash) => {
      const loaded = await loadRewardState(userHash);
      // 다른 앱으로 나간 사이 웹뷰가 새로 열렸다면, 다시 불러온 지금이 돌아온 순간이다.
      const mission = await completeVisitMissionReward(loaded);
      setState(mission.state);
      if (mission.completed) {
        setGuardArrived(true);
      }
    });
  }, []);

  useEffect(() => {
    getPersistedValue(NOTIFICATION_PROMPT_STORAGE_KEY).then(
      (raw) => setNotificationPrompt(parseNotificationPromptState(raw)),
      () => setNotificationPrompt(parseNotificationPromptState(null)),
    );
  }, []);

  useEffect(() => {
    getPersistedValue(PROMOTION_SUSPENSION_STORAGE_KEY).then((raw) => {
      const saved = parsePromotionSuspension(raw);

      if (saved == null) {
        return;
      }

      if (isPromotionSuspended(saved, PROMOTION_CODE)) {
        setPromotionSuspension(saved);
        return;
      }

      // 프로모션 코드가 바뀌었거나 재시도 시간이 지났으면 기록을 지우고 다시 시도한다.
      setPersistedValue(PROMOTION_SUSPENSION_STORAGE_KEY, '');
    });
  }, []);

  // 보상형 광고를 미리 불러 둔다. 1005(제한된 지면)면 누르기 전에 광고 버튼이 숨는다.
  useEffect(() => {
    if (rewardedAdMode !== 'live') {
      return;
    }

    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    getRewardedAdController(REWARDED_AD_GROUP_ID).then((controller) => {
      if (cancelled) {
        return;
      }

      if (controller == null) {
        setAdStatus('unsupported');
        return;
      }

      setAdStatus(controller.getStatus());
      unsubscribe = controller.subscribe(setAdStatus);
      controller.preload();
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // 방문 미션: 다른 앱을 보고 돌아오면(화면이 다시 보이면) 오늘 첫 1번 보초 동전쥐 1시간 보호를 켠다.
  useEffect(() => {
    const markLeft = () => {
      if (stateRef.current?.visitMissionPendingAt != null) {
        leftForVisitMissionRef.current = true;
      }
    };
    const handleReturn = async () => {
      const current = stateRef.current;
      if (!leftForVisitMissionRef.current || current?.visitMissionPendingAt == null) {
        return;
      }

      leftForVisitMissionRef.current = false;
      const mission = await completeVisitMissionReward(current);
      setState(mission.state);
      if (mission.completed) {
        setGuardArrived(true);
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        markLeft();
      } else {
        void handleReturn();
      }
    };
    const handleFocus = () => void handleReturn();

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', markLeft);
    window.addEventListener('blur', markLeft);
    window.addEventListener('pageshow', handleFocus);
    window.addEventListener('focus', handleFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', markLeft);
      window.removeEventListener('blur', markLeft);
      window.removeEventListener('pageshow', handleFocus);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  useEffect(() => {
    if (toast == null) {
      return;
    }

    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!goldenCaveOpen || !goldenCaveSearching) {
      return;
    }

    const timer = window.setTimeout(() => {
      setGoldenJarPreviewCoins(getGoldenJarCoins());
      setGoldenCaveSearching(false);
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [goldenCaveOpen, goldenCaveSearching]);

  useEffect(() => {
    if (state == null) {
      return;
    }

    const eventKey = getJarProgressReachedEventKey(state);
    if (eventKey == null || trackedJarProgressReachedRef.current === eventKey) {
      return;
    }

    const storageKey = getJarProgressReachedStorageKey(state.userHash);
    if (localStorage.getItem(storageKey) === eventKey) {
      trackedJarProgressReachedRef.current = eventKey;
      return;
    }

    trackedJarProgressReachedRef.current = eventKey;
    localStorage.setItem(storageKey, eventKey);
    void trackConversionEvent('jar_progress_reached_1000', {
      coins: state.coins,
      jarGoal: state.jarGoal,
      completedJars: state.completedJars,
    });
  }, [state]);

  const pendingCoins = useMemo(() => {
    if (state == null) {
      return 0;
    }

    return getPendingCoins(state, now);
  }, [state, now]);

  const nextCoinRemainingMs = useMemo(() => {
    if (state == null) {
      return 0;
    }

    return getNextCoinRemainingMs(state, now);
  }, [state, now]);

  if (state == null) {
    return (
      <main className="app app--loading">
        <div className="loadingMark">
          <Vault size={28} />
        </div>
      </main>
    );
  }

  const progress = getJarProgress(state);
  const level = getCurrentLevel(state.coins);
  const totalTossPoints = getTotalTossPoints(state);
  const jarFull = state.coins >= state.jarGoal;
  const jarBroken = isJarBroken(state, now);
  const jarRepairReady = isJarRepairReady(state, now);
  const jarRepairRemainingMs = getJarRepairRemainingMs(state, now);
  const todayKey = getTodayKey();
  const visitMission = getVisitMissionStatus(state, todayKey);
  const checkInAvailable = isDailyCheckInAvailable(state, todayKey);
  const checkInRewardAmount = getDailyCheckInRewardAmount(state.streak);
  const obstacleEvent = getCurrentObstacleEvent(state);
  const obstacleProtectionActive = isObstacleProtectionActive(state);
  const adFeaturesVisible = areAdFeaturesVisible(rewardedAdMode, adStatus, isDev);
  const obstacleCopy = getObstacleCopy(obstacleEvent, obstacleProtectionActive, state, adFeaturesVisible, now);
  const promotionSuspended = isPromotionSuspended(promotionSuspension, PROMOTION_CODE, now);
  const inviteStatus = getFriendInviteStatus(state, todayKey);
  // 바로가기 카드와 한꺼번에 뜨지 않게, 바로가기 안내가 떠 있는 동안에는 알림 카드를 숨긴다.
  const notificationPromptVisible =
    notificationPrompt != null &&
    !homeShortcutOpen &&
    shouldShowNotificationPrompt({
      templateReady: hasNotificationTemplateCode(),
      usedCoreFeature: hasUsedCoreFeature(state.ledger),
      prompt: notificationPrompt,
      now,
    });
  const heroGuide = getHeroGuide({
    jarBroken,
    jarRepairReady,
    jarRepairRemainingMs,
    jarFull,
    pendingCoins,
    obstacleEvent,
    promotionSuspended,
    adFeaturesVisible,
  });
  const scene = getStageScene({
    jarBroken,
    jarRepairReady,
    obstacleEvent,
    obstacleProtectionActive,
    superMouseActive: false,
    goldenJarPreviewCoins,
    protectionRemaining: formatProtectionRemaining(state.obstacleSafeUntil, now),
  });

  const runAction = async (actionName: string, action: () => Promise<void>) => {
    if (busyAction != null) {
      return;
    }

    setBusyAction(actionName);
    try {
      await action();
    } catch {
      setToast({
        title: '처리하지 못했어요',
        description: '잠시 뒤 다시 시도해 주세요.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  /** 복돈을 받은 직후(좋다고 느낀 순간)에만, 하루 한 번 이하로 바로가기를 안내한다. 닫으면 다시 안 띄운다. */
  const offerHomeShortcut = async () => {
    const prompt = parseHomeShortcutPromptState(
      await getPersistedValue(HOME_SHORTCUT_PROMPT_STORAGE_KEY).catch(() => null),
    );
    if (!shouldOfferHomeShortcut(prompt, todayKey, true)) {
      return;
    }

    await setPersistedValue(HOME_SHORTCUT_PROMPT_STORAGE_KEY, JSON.stringify(markHomeShortcutShown(prompt, todayKey))).catch(
      () => undefined,
    );
    setHomeShortcutOpen(true);
    void trackConversionEvent('home_shortcut_prompt_shown', {});
  };

  const closeHomeShortcut = async () => {
    setHomeShortcutOpen(false);
    const prompt = parseHomeShortcutPromptState(
      await getPersistedValue(HOME_SHORTCUT_PROMPT_STORAGE_KEY).catch(() => null),
    );
    await setPersistedValue(HOME_SHORTCUT_PROMPT_STORAGE_KEY, JSON.stringify(dismissHomeShortcut(prompt))).catch(
      () => undefined,
    );
  };

  const saveNotificationPrompt = async (next: NotificationPromptState) => {
    setNotificationPrompt(next);
    await setPersistedValue(NOTIFICATION_PROMPT_STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
  };

  const closeNotificationPrompt = async () => {
    await saveNotificationPrompt(snoozeNotificationPrompt(notificationPrompt ?? parseNotificationPromptState(null), Date.now()));
  };

  const claimCoins = async () => {
    if (jarBroken) {
      setToast({
        title: '항아리가 깨졌어요',
        description: '새 항아리로 바꾼 뒤 다시 복돈을 모을 수 있어요.',
      });
      return;
    }

    const result = await claimAccumulatedCoins(state, now);
    setState(result.state);
    setToast(
      result.claimed > 0
        ? { title: `복돈 ${formatCoin(result.claimed)}을 받았어요`, description: '시간이 지나면 다시 쌓여요.' }
        : { title: '아직 받을 복돈이 없어요', description: '조금 더 기다리거나 광고로 황금항아리를 열어보세요.' },
    );
    if (result.claimed > 0) {
      await offerHomeShortcut();
    }
  };

  const summonSuperMouseWithAd = async () => {
    if (jarBroken || jarFull) {
      setToast({
        title: jarBroken ? '항아리를 먼저 바꿔주세요' : '항아리가 가득 찼어요',
        description: jarBroken ? '새 항아리로 바꾼 뒤 슈퍼 동전쥐를 부를 수 있어요.' : '항아리를 비운 뒤 다시 받을 수 있어요.',
      });
      return;
    }

    const ad = await playRewardedAd('super_mouse', false);
    if (!ad) {
      return;
    }

    const bonusCoins = getSuperMouseBonus();
    const result = await grantReward(state, {
      reason: 'super_mouse',
      rewardKey: `${new Date().toISOString()}:super_mouse`,
      amount: bonusCoins,
    });

    setState(result.state);
    setRewardEvent({
      type: 'super',
      title: '슈퍼 동전쥐가 나타났어요',
      description: result.granted
        ? `슈퍼 동전쥐가 황금 코인 ${formatCoin(bonusCoins)}을 바로 항아리에 담았어요.`
        : '항아리가 가득 차서 먼저 항아리를 비워야 해요.',
      amount: result.granted ? bonusCoins : undefined,
    });
    setToast({
      title: result.granted ? `슈퍼 동전쥐가 ${formatCoin(bonusCoins)}을 가져왔어요` : '항아리가 이미 가득 찼어요',
      description: result.granted ? '광고 보상 복돈을 바로 받았어요.' : '항아리를 비운 뒤 다시 받을 수 있어요.',
    });
  };

  const startGoldenCaveSearch = async () => {
    if (state.openedGoldenJarToday) {
      setToast({
        title: '오늘 황금항아리는 이미 열었어요',
        description: '내일 다시 도전할 수 있어요.',
      });
      return;
    }

    setGoldenJarPreviewCoins(null);
    setGoldenCaveSearching(true);
    setGoldenCaveOpen(true);
  };

  const claimGoldenJarWithAd = async () => {
    if (goldenJarPreviewCoins == null) {
      return;
    }

    const ad = await playRewardedAd('golden_jar', true);
    if (!ad) {
      return;
    }

    const coins = goldenJarPreviewCoins;
    const result = await grantReward(state, {
      reason: 'golden_jar',
      rewardKey: `${getTodayKey()}:golden_jar`,
      amount: coins,
    });

    setState(result.state);
    setGoldenJarPreviewCoins(null);
    setGoldenCaveOpen(false);
    if (result.granted) {
      setRewardEvent({
        type: 'golden',
        title: '황금 동굴 탐색 완료',
        description: `동전쥐가 황금 동굴에서 ${formatCoin(coins)}을 찾아왔어요.`,
        amount: coins,
      });
    }
    setToast({
      title: result.granted ? `황금 동굴에서 ${formatCoin(coins)}` : '항아리가 이미 가득 찼어요',
      description: result.granted ? '동전쥐가 오늘의 보너스 복돈을 찾았어요.' : '먼저 항아리를 교체한 뒤 다시 받아주세요.',
    });
  };

  const clearObstacleWithAd = async () => {
    const ad = await playRewardedAd('obstacle_clear', false);
    if (!ad) {
      return;
    }

    const next = await clearObstacleEvent(state);
    setState(next);
    setRewardEvent({
      type: 'guard',
      title: obstacleEvent === 'coin_thief' ? '보초쥐가 복돈을 지켜요' : '보초쥐가 길을 열었어요',
      description:
        obstacleEvent === 'coin_thief'
          ? '1시간 동안 도둑쥐가 복돈을 노리지 못해요.'
          : '1시간 동안 고양이가 길목에 나타나지 않아요.',
    });
    setToast({
      title: obstacleEvent === 'coin_thief' ? '보초쥐를 세웠어요' : '보초쥐가 길을 열었어요',
      description: obstacleEvent === 'coin_thief' ? '1시간 동안 복돈을 지켜줘요.' : '1시간 동안 고양이가 나타나지 않아요.',
    });
  };

  const inviteFriend = async () => {
    const inviteStatus = getFriendInviteStatus(state, todayKey);
    const canReward = inviteStatus.available && !jarFull && !jarBroken;
    const shared = await shareMiniAppLink(getMiniAppDeepLink(SELF_APP_NAME), getInviteMessage, SHARE_OG_IMAGE);

    if (shared.status !== 'shared') {
      setToast({
        title: '공유 화면을 열지 못했어요',
        description: '토스앱을 최신 버전으로 업데이트한 뒤 다시 시도해 주세요.',
      });
      return;
    }

    await trackConversionEvent('friend_invite_shared', {
      rewarded: canReward,
      todayCount: inviteStatus.todayCount,
      totalCount: inviteStatus.totalCount,
      isMock: shared.isMock,
    });

    if (!canReward) {
      setToast({
        title: '친구에게 링크를 보냈어요',
        description: !inviteStatus.available
          ? inviteStatus.blockedBy === 'total_limit'
            ? '친구 초대 복돈은 모두 받았어요. 알려주셔서 고마워요.'
            : '오늘 초대 복돈은 이미 받았어요. 내일 또 받을 수 있어요.'
          : '항아리를 비운 뒤에 초대 복돈을 받을 수 있어요.',
      });
      return;
    }

    const result = await grantFriendInviteReward(state, todayKey);
    setState(result.state);
    setToast({
      title: result.granted ? `초대 복돈 ${formatCoin(result.amount)}을 받았어요` : '친구에게 링크를 보냈어요',
      description: result.granted
        ? shared.isMock
          ? '브라우저에서는 테스트 공유로 처리했어요.'
          : '친구가 링크를 누르면 토스에서 돈항아리가 열려요.'
        : '항아리를 비운 뒤에 초대 복돈을 받을 수 있어요.',
    });
  };

  const openOtherApp = async (app: OtherMiniApp) => {
    await trackConversionEvent('other_app_opened', { appName: app.appName });
    // 오늘 아직 안 받았으면 '나갔다 오는 중'을 먼저 저장한다(이동하면 이 화면이 사라질 수 있어서).
    // 보호는 돌아왔을 때 켠다.
    const mission = await startVisitMissionReward(state, todayKey);
    setState(mission.state);
    const opened = await openMiniApp(getMiniAppDeepLink(app.appName));
    if (!opened) {
      if (mission.started) {
        setState(await cancelVisitMissionReward(mission.state));
      }
      setToast({
        title: `${app.title}을 열지 못했어요`,
        description: '잠시 뒤 다시 시도해 주세요.',
      });
    }
  };

  const closeRewardEvent = async () => {
    const event = rewardEvent;
    setRewardEvent(null);

    if (event?.reviewMoment !== true) {
      return;
    }

    // 포인트를 받은 직후, 사용자가 결과를 확인하고 닫았을 때만 부탁한다.
    // 노출 여부·작성 여부와 관계없이 다음 흐름은 그대로 이어진다.
    const lastRequestedAt = parseReviewRequestedAt(await getPersistedValue(REVIEW_REQUEST_STORAGE_KEY));
    if (
      !shouldRequestReview({
        requestedThisSession: reviewRequestedThisSessionRef.current,
        lastRequestedAt,
        jarBroke: false,
        now: Date.now(),
      })
    ) {
      return;
    }

    reviewRequestedThisSessionRef.current = true;
    const status = await requestMiniAppReview();
    if (status === 'requested') {
      await setPersistedValue(REVIEW_REQUEST_STORAGE_KEY, new Date().toISOString());
      await trackConversionEvent('review_requested', { completedJars: state.completedJars });
    }
  };

  const claimCheckIn = async () => {
    if (jarFull) {
      setToast({
        title: '항아리가 이미 가득 찼어요',
        description: '먼저 항아리를 교체한 뒤 출석 보상을 받아주세요.',
      });
      return;
    }

    const result = await claimDailyCheckIn(state, todayKey);
    setState(result.state);
    setToast(
      result.checkedIn
        ? {
            title: `출석 복돈 ${formatCoin(result.amount)}을 받았어요`,
            description: `${state.streak}일 연속 방문 중이에요. ${getNextCheckInBonusLabel(state.streak)}가 기다려요.`,
          }
        : {
            title: '오늘 출석 보상을 이미 받았어요',
            description: '내일 다시 복돈을 받을 수 있어요.',
          },
    );
    if (result.checkedIn) {
      await offerHomeShortcut();
    }

  };

  const requestNotifications = async () => {
    if (!hasNotificationTemplateCode()) {
      return;
    }

    const result = await requestRewardNotificationAgreement(NOTIFICATION_TEMPLATE_CODE);
    if (result.status === 'unavailable') {
      setToast({
        title: '알림을 연결하지 못했어요',
        description: '토스앱에서 다시 시도해 주세요.',
      });
      return;
    }

    if (result.status === 'rejected') {
      await closeNotificationPrompt();
      setToast({
        title: '알림을 받지 않을게요',
        description: '복돈은 들어오실 때 그대로 받을 수 있어요.',
      });
      return;
    }

    await saveNotificationPrompt(markNotificationAgreed(notificationPrompt ?? parseNotificationPromptState(null)));
    await trackConversionEvent('notification_agreed', { status: result.status });
    setToast({
      title: result.status === 'already_agreed' ? '이미 알림을 받고 있어요' : '복돈 알림을 켰어요',
      description: '매일 저녁 8시에 복돈 도착을 알려드릴게요.',
    });
  };

  const finishJar = async () => {
    if (jarBroken) {
      if (!jarRepairReady) {
        const ad = await playRewardedAd('jar_repair', true);
        if (!ad) {
          return;
        }
      }

      const next = await repairJar(state);
      setState(next);
      setToast({
        title: '새 항아리로 바꿨어요',
        description: jarRepairReady || !adFeaturesVisible ? '다시 복돈을 모을 수 있어요.' : '광고를 보고 바로 새 항아리를 받았어요.',
      });
      return;
    }

    if (state.coins < state.jarGoal) {
      setToast({
        title: '아직 항아리가 덜 찼어요',
        description: '복돈을 더 모으면 항아리를 완성할 수 있어요.',
      });
      return;
    }

    if (!hasPromotionCode()) {
      setToast({
        title: '프로모션 코드가 필요해요',
        description: '.env에 VITE_PROMOTION_CODE와 지급 금액을 설정해 주세요.',
      });
      return;
    }

    // 프로모션이 멈춘 동안에는 광고부터 태우지 않는다.
    const suspension = promotionSuspension;
    if (suspension != null && isPromotionSuspended(suspension, PROMOTION_CODE)) {
      const blocked = describePromotionFailure(suspension.errorCode);
      await trackConversionEvent('reward_claim_blocked', {
        errorCode: suspension.errorCode,
        suspended: true,
        beforeAd: true,
      });
      setToast({ title: blocked.title, description: blocked.description });
      return;
    }

    await trackConversionEvent('reward_claim_started', {
      coins: state.coins,
      jarGoal: state.jarGoal,
      completedJars: state.completedJars,
    });

    const ad = await playRewardedAd('jar_completion', true);
    if (!ad) {
      return;
    }

    const promotion = await grantPromotionPoint(PROMOTION_CODE, PROMOTION_REWARD_AMOUNT);
    if (!promotion.granted) {
      const failure = describePromotionFailure(promotion.errorCode, promotion.message);
      await trackConversionEvent('reward_claim_blocked', {
        errorCode: promotion.errorCode ?? null,
        suspended: failure.suspended,
        beforeAd: false,
      });

      if (failure.suspended && promotion.errorCode != null) {
        const next = createPromotionSuspension(PROMOTION_CODE, promotion.errorCode, new Date().toISOString());
        setPromotionSuspension(next);
        await setPersistedValue(PROMOTION_SUSPENSION_STORAGE_KEY, JSON.stringify(next));
      }

      setToast({ title: failure.title, description: failure.description });
      return;
    }

    const result = await completeJar(state);
    if (result.completed) {
      await trackConversionEvent('reward_claim_completed', {
        coins: state.coins,
        jarGoal: state.jarGoal,
        completedJars: state.completedJars + 1,
        jarBroke: result.jarBroke === true,
      });
    }

    if (promotionSuspension != null) {
      setPromotionSuspension(null);
      await setPersistedValue(PROMOTION_SUSPENSION_STORAGE_KEY, '');
    }

    // 테스트 프로모션 코드로 호출하면 실제 포인트가 오가지 않으므로 그대로 알려준다.
    const testPayout = promotion.isTest || promotion.isMock;
    const nextState = result.completed
      ? await recordPromotionPointReward(result.state, PROMOTION_REWARD_AMOUNT, promotion.key)
      : result.state;
    setState(nextState);
    if (result.completed) {
      setRewardEvent({
        type: 'exchange',
        title: result.jarBroke ? '토스 포인트 받고 항아리가 깨졌어요' : '항아리를 비웠어요',
        description: result.jarBroke
          ? '토스 포인트 지급 요청을 마쳤어요. 깨진 항아리는 새 항아리로 바꿔야 다시 복돈을 모을 수 있어요.'
          : testPayout
            ? '테스트 지급으로 처리했어요. 실제 포인트는 지급되지 않고, 새 항아리로 다시 모을 수 있어요.'
            : '토스 포인트 지급 요청이 완료됐고 새 항아리로 다시 모을 수 있어요.',
        reviewMoment: !result.jarBroke,
      });
    }
    setToast({
      title: result.completed
        ? testPayout
          ? '테스트 지급 호출 완료'
          : '토스 포인트 지급 요청 완료'
        : '아직 항아리가 덜 찼어요',
      description: result.jarBroke
        ? adFeaturesVisible
          ? '항아리를 바꾸다 깨뜨려버렸어요. 광고를 보면 바로 새 항아리로 바꿀 수 있어요.'
          : '항아리를 바꾸다 깨뜨려버렸어요. 새 항아리 받기를 눌러 주세요.'
        : result.completed
          ? testPayout
            ? '테스트 코드라 실제 포인트는 지급되지 않았어요.'
            : '새 항아리로 바꾸고 다시 복돈을 모아요.'
          : '복돈을 더 모으면 항아리를 완성할 수 있어요.',
    });
  };

  /**
   * 보상형 광고를 띄운다. true면 보상을 주거나 다음 단계로 진행한다.
   * 보상은 userEarnedReward를 받았을 때만 준다. 중간에 닫으면 false다.
   * allowWithoutAd: 광고를 띄울 수 없을 때(ID 없음, 1005, 재고 부족, 표시 실패)도 진행해야 하는 기능.
   */
  const playRewardedAd = async (placement: string, allowWithoutAd: boolean) => {
    if (!adFeaturesVisible) {
      if (!allowWithoutAd) {
        setToast(getAdBlockedCopy('unavailable'));
      }

      return allowWithoutAd;
    }

    if (isDev && rewardedAdMode === 'dev-skip') {
      // 개발 서버에서만 온다. 출시 빌드에서 ID가 없으면 adFeaturesVisible이 false다.
      setToast({
        title: '[개발] 광고 그룹 ID 없이 진행해요',
        description: '.env에 VITE_REWARDED_AD_GROUP_ID를 넣으면 실제 광고가 떠요.',
      });
      return true;
    }

    await trackConversionEvent('ad_watch_for_reward_started', {
      placement,
      adGroupId: REWARDED_AD_GROUP_ID,
    });

    const { outcome, isMock } = await showRewardedAd(REWARDED_AD_GROUP_ID);

    if (outcome === 'earned') {
      await trackConversionEvent('ad_watch_for_reward_completed', {
        placement,
        adGroupId: REWARDED_AD_GROUP_ID,
        isMock,
      });
    }

    if (shouldProceedAfterAd(outcome, allowWithoutAd)) {
      return true;
    }

    setToast(getAdBlockedCopy(outcome));
    return false;
  };

  return (
    <main className="app moneyJarApp">
      <section className="jarHero">
        <div className="heroTop">
          <div>
            <p className="eyebrow">오늘의 돈항아리</p>
            <h1>동전쥐가 복돈을 모으고 있어요</h1>
          </div>
          <button className="helpButton" type="button" aria-label="돈항아리 가이드 열기" onClick={() => setGuideOpen(true)}>
            <HelpCircle size={22} />
          </button>
        </div>

        <div className="jarStage" aria-label="돈항아리 진행도">
          <div className="speech">
            <Coins size={18} />
            <span>
              {jarBroken
                ? jarRepairReady
                  ? '새 항아리를 받을 수 있어요'
                  : `다시 준비 중 · ${formatDuration(jarRepairRemainingMs)}`
                : jarFull
                  ? '항아리가 가득 찼어요'
                : pendingCoins > 0
                ? `동전쥐가 ${formatCoin(pendingCoins)}을 가져왔어요`
                : obstacleEvent === 'cat_nap'
                  ? `고양이가 낮잠 중이라 돌아오는 중 · ${formatDuration(nextCoinRemainingMs)}`
                  : obstacleEvent === 'coin_thief'
                    ? `도둑쥐가 복돈을 노리는 중 · ${formatDuration(nextCoinRemainingMs)}`
                    : `동전쥐가 돌아오는 중 · ${formatDuration(nextCoinRemainingMs)}`}
            </span>
          </div>
          <div className="jarVisual">
            <StageEvent scene={scene} />
            <div className="coinMouse" aria-hidden="true">
              <CharacterVisual type="mouse" />
            </div>
            <div className="fallingCoin" style={{ animationDuration: `${getCoinDropIntervalMs(state, now)}ms` }} />
            <div className="jarNeck" />
            <div className="jarBody">
              <div className="jarFill" style={{ height: `${Math.max(progress, 8)}%` }} />
              <div className="jarCoins" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
            </div>
            <div className="jarBase" />
          </div>
        </div>

        <div className="jarStats">
          <div>
            <span>모은 복돈</span>
            <strong>{formatCoin(state.coins)}</strong>
          </div>
          <div>
            <span>항아리 목표</span>
            <strong>{formatCoin(state.jarGoal)}</strong>
          </div>
        </div>

        <div className="progressBlock">
          <div className="progressLabel">
            <span>{level.name}</span>
            <b>{Math.floor(progress)}%</b>
          </div>
          <div className="progressTrack">
            <div className="progressFill" style={{ width: `${progress}%` }} />
          </div>
        </div>

        <div className="actionGuide">
          <strong>{heroGuide.title}</strong>
          <span>{heroGuide.description}</span>
        </div>

        <Button
          size="large"
          disabled={
            busyAction != null ||
            (!jarBroken && jarFull && promotionSuspended) ||
            (!jarBroken && !jarFull && pendingCoins <= 0)
          }
          onClick={() => runAction(jarBroken || jarFull ? 'complete' : 'claim', jarBroken || jarFull ? finishJar : claimCoins)}
        >
          {jarBroken
            ? jarRepairReady
              ? '새 항아리 받기'
              : adFeaturesVisible
                ? '광고 보고 새 항아리 받기'
                : '새 항아리 받기'
            : jarFull
              ? promotionSuspended
                ? '지금은 포인트 받기를 쉬어요'
                : adFeaturesVisible
                  ? '광고 보고 항아리 비우기'
                  : '항아리 비우기'
            : pendingCoins > 0
            ? `동전쥐에게 ${formatCoin(pendingCoins)} 받기`
            : obstacleEvent === 'cat_nap'
              ? `고양이 피해 오는 중 ${formatDuration(nextCoinRemainingMs)}`
              : obstacleEvent === 'coin_thief'
                ? `복돈 지키는 중 ${formatDuration(nextCoinRemainingMs)}`
                : `동전쥐 기다리는 중 ${formatDuration(nextCoinRemainingMs)}`}
        </Button>
      </section>

      {homeShortcutOpen ? <HomeShortcutCard onClose={() => void closeHomeShortcut()} /> : null}

      <section className="boostGrid" aria-label="보너스">
        {adFeaturesVisible ? (
          <BoostCard
            icon={<Zap size={26} />}
            title="슈퍼 동전쥐"
            description="광고 보고 황금 코인을 바로 받아요"
            badge="AD"
            disabled={busyAction != null || jarBroken || jarFull}
            loading={busyAction === 'double'}
            onClick={() => runAction('double', summonSuperMouseWithAd)}
          />
        ) : null}
        <BoostCard
          icon={<Gift size={26} />}
          title="황금 동굴"
          description={
            state.openedGoldenJarToday
              ? '내일 다시 갈 수 있어요'
              : goldenJarPreviewCoins != null
                ? `${formatCoin(goldenJarPreviewCoins)} 발견 · ${adFeaturesVisible ? '광고 보고 받기' : '받기'}`
                : '보너스 복돈 먼저 찾기'
          }
          badge={adFeaturesVisible ? 'AD' : undefined}
          disabled={busyAction != null || state.openedGoldenJarToday}
          loading={busyAction === 'golden'}
          onClick={() => runAction('golden', startGoldenCaveSearch)}
        />
      </section>

      <FriendInviteCard
        status={inviteStatus}
        jarBlocked={jarFull || jarBroken}
        busy={busyAction != null}
        loading={busyAction === 'invite'}
        onClick={() => runAction('invite', inviteFriend)}
      />

      <section className="missionList">
        {obstacleCopy != null ? (
          <MissionRow
            icon={obstacleCopy.icon}
            title={obstacleCopy.title}
            description={obstacleCopy.description}
            actionLabel={obstacleCopy.actionLabel}
            disabled={obstacleProtectionActive || !adFeaturesVisible || busyAction != null}
            loading={busyAction === 'boost'}
            onClick={() => runAction('boost', clearObstacleWithAd)}
          />
        ) : null}
        <MissionRow
          icon={<CalendarCheck size={22} />}
          title="오늘 출석 보상"
          description={
            checkInAvailable
              ? `${state.streak}일 연속 · 지금 ${formatCoin(checkInRewardAmount)} 받기`
              : `${state.streak}일 연속 방문 완료 · ${getNextCheckInBonusLabel(state.streak)}`
          }
          actionLabel={checkInAvailable ? '받기' : '완료'}
          disabled={!checkInAvailable || busyAction != null || jarFull}
          loading={busyAction === 'checkin'}
          onClick={() => runAction('checkin', claimCheckIn)}
        />
      </section>

      {notificationPromptVisible ? (
        <NotificationPromptCard
          busy={busyAction != null}
          loading={busyAction === 'notification'}
          onAgree={() => runAction('notification', requestNotifications)}
          onClose={() => void closeNotificationPrompt()}
        />
      ) : null}

      <section className="pointSummary" aria-label="토스 포인트 누적 지급 내역">
        <div>
          <BadgeCheck size={22} />
          <div>
            <h2>{totalTossPoints > 0 ? '받은 토스 포인트' : '첫 토스 포인트를 받아보세요'}</h2>
            <p>
              {totalTossPoints > 0
                ? '항아리를 비우고 지급 요청이 완료된 금액이에요.'
                : adFeaturesVisible
                  ? '항아리를 가득 채운 뒤 광고를 보면 포인트 지급을 요청해요.'
                  : '항아리를 가득 채운 뒤 비우면 포인트 지급을 요청해요.'}
            </p>
          </div>
        </div>
        <strong>{totalTossPoints.toLocaleString('ko-KR')}원</strong>
      </section>

      <TossBannerAd
        adGroupId={FEED_AD_GROUP_ID}
        enabled={hasFeedAdGroupId()}
        variant="card"
        className="feedAdSlot"
        fallbackTitle="추천 광고 영역"
        fallbackDescription="토스앱에서 피드형 광고가 표시돼요."
      />

      <section className="history">
        <div className="sectionTitle">
          <History size={19} />
          <h2>최근 적립</h2>
        </div>
        {state.ledger.length === 0 ? (
          <p className="empty">아직 적립 내역이 없어요.</p>
        ) : (
          <ul>
            {state.ledger.slice(0, 5).map((item) => (
              <li key={item.id}>
                <BadgeCheck size={18} />
                <span>
                  {getReasonLabel(item.reason)}
                  <small>{formatLedgerDate(item.createdAt)}</small>
                </span>
                <b>{formatLedgerAmount(item.reason, item.amount)}</b>
              </li>
            ))}
          </ul>
        )}
      </section>

      {OTHER_APPS.length > 0 ? (
        <section className="otherApps" aria-label="함께 보면 좋은 미니앱, 같은 제작자가 만들었어요">
          <div className="sectionTitle">
            <h2>함께 보면 좋은 미니앱</h2>
          </div>
          <p className="otherAppsMaker">같은 제작자가 만들었어요</p>
          <p className="otherAppsNotice">누르면 돈항아리를 나가 다른 미니앱으로 이동해요</p>
          <VisitMissionLine status={visitMission} />
          <ul>
            {OTHER_APPS.map((app) => (
              <li key={app.appName}>
                <button type="button" disabled={busyAction != null} onClick={() => openOtherApp(app)}>
                  <img
                    src={`${import.meta.env.BASE_URL}${app.icon}`}
                    alt=""
                    width={52}
                    height={52}
                    loading="lazy"
                    decoding="async"
                  />
                  <span>
                    <strong>{app.title}</strong>
                    <small>{app.description}</small>
                  </span>
                  <ExternalLink size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <TossBannerAd
        adGroupId={BANNER_AD_GROUP_ID}
        enabled={hasBannerAdGroupId()}
        variant="expanded"
        className="bottomAdSlot"
        fallbackTitle="하단 배너 광고 영역"
        fallbackDescription="토스앱에서 배너 광고가 표시돼요."
      />

      {toast != null ? (
        <div className="toast" role="status">
          <strong>{toast.title}</strong>
          <span>{toast.description}</span>
        </div>
      ) : null}

      {goldenCaveOpen ? (
        <Modal title="황금 동굴" onClose={() => setGoldenCaveOpen(false)}>
          <div className="goldenCave">
            <div className="caveMotion" aria-hidden="true">
              <CharacterVisual type="cave" />
            </div>
            {goldenCaveSearching ? (
              <>
                <strong>동전쥐가 동굴을 탐색 중이에요</strong>
                <p>잠시 후 오늘 찾은 복돈을 알려드릴게요.</p>
              </>
            ) : (
              <>
                <strong>{formatCoin(goldenJarPreviewCoins ?? 0)}을 발견했어요</strong>
                <p>
                  {adFeaturesVisible
                    ? '광고를 끝까지 보면 발견한 복돈을 항아리에 담을 수 있어요.'
                    : '받기를 누르면 발견한 복돈을 항아리에 담아요.'}
                </p>
                <Button size="large" disabled={busyAction != null} onClick={() => runAction('golden', claimGoldenJarWithAd)}>
                  {adFeaturesVisible ? '광고 보고 ' : ''}
                  {formatCoin(goldenJarPreviewCoins ?? 0)} 받기
                </Button>
              </>
            )}
          </div>
        </Modal>
      ) : null}

      {guideOpen ? (
        <Modal title="돈항아리 가이드" onClose={() => setGuideOpen(false)}>
          <div className="guideList">
            <GuideItem visual="mouse" title="동전쥐" description={`5분마다 복돈을 가져와요. 최대 ${getRewardMaxAccumulationHours()}시간까지 쌓여요.`} />
            <GuideItem visual="super" title="슈퍼 동전쥐" description={`광고를 보면 황금 코인 ${formatCoin(getSuperMouseBonus())}을 바로 항아리에 담아요.`} />
            <GuideItem visual="guard" title="보초쥐" description="광고를 보거나, 함께 보면 좋은 미니앱을 둘러보고 오면(하루 1번) 1시간 동안 고양이와 도둑쥐를 막아줘요." />
            <GuideItem visual="cave" title="황금 동굴" description="먼저 동굴을 탐색해 발견한 복돈을 확인하고, 광고를 보면 받을 수 있어요." />
            <GuideItem visual="cat" title="고양이 낮잠" description="고양이가 길목에 있으면 동전쥐가 8분 뒤에 돌아와요. 광고로 1시간 동안 피할 수 있어요." />
            <GuideItem visual="thief" title="도둑쥐" description="도둑쥐가 나타나면 다음 복돈이 줄어요. 광고로 보초를 세우면 1시간 동안 막아요." />
            <GuideItem visual="point" title="토스 포인트" description="항아리를 가득 채운 뒤 광고 보고 항아리를 비우면 토스 포인트 지급을 요청해요." />
            <GuideItem visual="calendar" title="오늘 출석 보상" description="매일 한 번 받기를 누르면 복돈을 받아요. 연속 방문일이 늘수록 보상이 커져요." />
          </div>
        </Modal>
      ) : null}

      {guardArrived ? <GuardArrivedModal onClose={() => setGuardArrived(false)} /> : null}

      {rewardEvent != null ? (
        <RewardEventModal
          event={rewardEvent}
          onClose={() => void closeRewardEvent()}
          onShare={
            rewardEvent.type === 'exchange'
              ? () => {
                  // 결과를 친구에게 알리는 순간이라 리뷰 요청과 겹치지 않게 그냥 닫는다.
                  setRewardEvent(null);
                  void runAction('invite', inviteFriend);
                }
              : undefined
          }
        />
      ) : null}
    </main>
  );
}

type StageScene = {
  type: 'cat' | 'thief' | 'guard' | 'super' | 'golden' | 'broken' | null;
  label: string;
};

function StageEvent({ scene }: { scene: StageScene }) {
  if (scene.type == null) {
    return null;
  }

  return (
    <div className={`stageEvent stageEvent--${scene.type}`} aria-label={scene.label}>
      {scene.type === 'broken' ? <span className="stageEventIcon" /> : <CharacterVisual type={getCharacterTypeForScene(scene.type)} />}
      <small>{scene.label}</small>
    </div>
  );
}

type CharacterType = 'mouse' | 'super' | 'guard' | 'cat' | 'thief' | 'cave';

function getCharacterTypeForScene(sceneType: NonNullable<StageScene['type']>): CharacterType {
  if (sceneType === 'golden') {
    return 'cave';
  }

  if (sceneType === 'broken') {
    return 'mouse';
  }

  return sceneType;
}

function CharacterVisual({ type }: { type: CharacterType }) {
  if (type === 'cat') {
    return (
      <div className="character character--cat">
        <span className="charCatBody" />
        <span className="charCatHead">
          <span className="charCatEar charCatEarLeft" />
          <span className="charCatEar charCatEarRight" />
          <span className="charCatEye" />
          <span className="charCatNose" />
        </span>
      </div>
    );
  }

  if (type === 'cave') {
    return (
      <div className="character character--cave">
        <span className="charMountain" />
        <span className="charEntrance" />
        <span className="charSearchDust" />
        <span className="character character--mouse charCaveRunner">
          <MouseParts />
        </span>
        <span className="character character--mouse charCaveRunnerOut">
          <MouseParts />
        </span>
        <span className="charTreasureBox" />
        <span className="charTreasureText">300닢 발견</span>
      </div>
    );
  }

  return (
    <div className={`character character--${type}`}>
      {type === 'super' ? <span className="charCape" /> : null}
      {type === 'thief' ? <span className="charBag" /> : null}
      <MouseParts />
      {type === 'super' ? <span className="charBadge">S</span> : null}
      {type === 'guard' ? (
        <>
          <span className="charHelmet" />
          <span className="charSpear" />
        </>
      ) : null}
      {type === 'thief' ? <span className="charMask" /> : null}
    </div>
  );
}

function MouseParts() {
  return (
    <>
      <span className="charTail" />
      <span className="charEar charEarLeft" />
      <span className="charEar charEarRight" />
      <span className="charBody" />
      <span className="charCoin" />
    </>
  );
}

function getStageScene({
  jarBroken,
  jarRepairReady,
  obstacleEvent,
  obstacleProtectionActive,
  superMouseActive,
  goldenJarPreviewCoins,
  protectionRemaining,
}: {
  jarBroken: boolean;
  jarRepairReady: boolean;
  obstacleEvent: ReturnType<typeof getCurrentObstacleEvent>;
  obstacleProtectionActive: boolean;
  superMouseActive: boolean;
  goldenJarPreviewCoins: number | null;
  /** 보호 남은 시간(mm:ss). */
  protectionRemaining: string;
}): StageScene {
  if (jarBroken) {
    return {
      type: 'broken',
      label: jarRepairReady ? '새 항아리 대기 중' : '항아리 수리 중',
    };
  }

  if (goldenJarPreviewCoins != null) {
    return {
      type: 'golden',
      label: `${formatCoin(goldenJarPreviewCoins)} 발견`,
    };
  }

  if (obstacleProtectionActive) {
    return {
      type: 'guard',
      label: `보초 동전쥐가 지키는 중 · ${protectionRemaining}`,
    };
  }

  if (obstacleEvent === 'cat_nap') {
    return {
      type: 'cat',
      label: '고양이 낮잠 중',
    };
  }

  if (obstacleEvent === 'coin_thief') {
    return {
      type: 'thief',
      label: '도둑쥐 출몰',
    };
  }

  if (superMouseActive) {
    return {
      type: 'super',
      label: '슈퍼 동전쥐 대기',
    };
  }

  return {
    type: null,
    label: '',
  };
}

type TossBannerAdProps = {
  adGroupId: string;
  enabled: boolean;
  variant: 'card' | 'expanded';
  className: string;
  fallbackTitle: string;
  fallbackDescription: string;
};

function TossBannerAd({
  adGroupId,
  enabled,
  variant,
  className,
  fallbackTitle,
  fallbackDescription,
}: TossBannerAdProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [showFallback, setShowFallback] = useState(!enabled);

  useEffect(() => {
    const element = containerRef.current;
    if (!enabled || element == null) {
      setShowFallback(true);
      return;
    }

    let cancelled = false;
    let attached: { destroy: () => void } | null = null;
    setShowFallback(false);

    attachBannerAd(adGroupId, element, {
      variant,
      onFallback: () => {
        if (!cancelled) {
          setShowFallback(true);
        }
      },
    }).then((result) => {
      if (cancelled) {
        result?.destroy();
        return;
      }

      attached = result;
      if (result == null) {
        setShowFallback(true);
      }
    });

    return () => {
      cancelled = true;
      attached?.destroy();
    };
  }, [adGroupId, enabled, variant]);

  return (
    <section className={`adSlot ${className}`}>
      <div ref={containerRef} className="adContainer" aria-label={fallbackTitle} />
      {showFallback ? (
        <div className="adFallback">
          <span>AD</span>
          <div>
            <strong>{fallbackTitle}</strong>
            <p>{fallbackDescription}</p>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function formatCoin(amount: number) {
  return `${amount.toLocaleString()}닢`;
}

function formatLedgerAmount(reason: string, amount: number) {
  if (reason === 'promotion_point') {
    return `+${amount.toLocaleString()}원`;
  }

  return amount > 0 ? `+${formatCoin(amount)}` : '적용';
}

function formatLedgerDate(createdAt: string) {
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(createdAt));
}

function getTotalTossPoints(state: RewardState) {
  return state.ledger
    .filter((item) => item.reason === 'promotion_point')
    .reduce((total, item) => total + item.amount, 0);
}

function Modal({
  title,
  children,
  onClose,
  centered = false,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  /** 화면 가운데에 크게 띄운다(기본은 아래에서 올라오는 시트). */
  centered?: boolean;
}) {
  return (
    <div className={centered ? 'modalBackdrop modalBackdrop--center' : 'modalBackdrop'} role="presentation">
      <section className="modalSheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modalHeader">
          <h2>{title}</h2>
          <button type="button" aria-label="닫기" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

function RewardEventModal({
  event,
  onClose,
  onShare,
}: {
  event: RewardEvent;
  onClose: () => void;
  /** 있으면 결과 아래에 '친구에게 알려주기'를 보여준다(공유 링크 = 자연 유입). */
  onShare?: () => void;
}) {
  return (
    <Modal title={event.title} onClose={onClose}>
      <div className={`rewardEvent rewardEvent--${event.type}`}>
        <div className="rewardStage" aria-hidden="true">
          <CharacterVisual type={getCharacterTypeForReward(event.type)} />
          <span className="rewardCoin" />
        </div>
        {event.amount != null ? <strong>{formatCoin(event.amount)}</strong> : null}
        <p>{event.description}</p>
        <Button size="large" onClick={onClose}>
          확인
        </Button>
        {onShare != null ? (
          <button type="button" className="rewardShare" onClick={onShare}>
            <Share2 size={18} aria-hidden="true" />
            친구에게 돈항아리 알려주기
          </button>
        ) : null}
      </div>
    </Modal>
  );
}

function getCharacterTypeForReward(type: RewardEvent['type']): CharacterType {
  if (type === 'golden') {
    return 'cave';
  }

  if (type === 'guard') {
    return 'guard';
  }

  if (type === 'super') {
    return 'super';
  }

  return 'mouse';
}

function GuideItem({
  visual,
  title,
  description,
}: {
  visual: 'mouse' | 'super' | 'guard' | 'cave' | 'cat' | 'thief' | 'point' | 'calendar';
  title: string;
  description: string;
}) {
  return (
    <article className="guideItem">
      <div className={`guideVisual guideVisual--${visual}`} aria-hidden="true">
        {isCharacterVisual(visual) ? <CharacterVisual type={visual} /> : <span />}
      </div>
      <div>
        <strong>{title}</strong>
        <p>{description}</p>
      </div>
    </article>
  );
}

function isCharacterVisual(visual: Parameters<typeof GuideItem>[0]['visual']): visual is CharacterType {
  return visual === 'mouse' || visual === 'super' || visual === 'guard' || visual === 'cave' || visual === 'cat' || visual === 'thief';
}

function formatDuration(ms: number) {
  const totalSeconds = Math.max(Math.ceil(ms / 1000), 0);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

type BoostCardProps = {
  icon: React.ReactNode;
  title: string;
  description: string;
  badge?: string;
  disabled: boolean;
  loading: boolean;
  onClick: () => void;
};

function BoostCard({ icon, title, description, badge, disabled, loading, onClick }: BoostCardProps) {
  return (
    <button className="boostCard" disabled={disabled || loading} onClick={onClick}>
      {badge != null ? <span className="adBadge">{badge}</span> : null}
      <span className="boostIcon">{icon}</span>
      <strong>{title}</strong>
      <small>{loading ? '처리 중' : description}</small>
    </button>
  );
}

/**
 * 홈 화면 바로가기 안내. 홈 화면 추가는 토스 내비게이션 바 ⋯(더보기)의 '홈 화면에 추가하기'로만 할 수 있고
 * (토스앱 5.246.0 이상) 이를 여는 SDK API는 없어서, 버튼 대신 위치를 안내한다.
 */
function HomeShortcutCard({ onClose }: { onClose: () => void }) {
  return (
    <section className="growthCard" aria-label="홈 화면에 추가 안내">
      <span className="growthIcon" aria-hidden="true">
        <Smartphone size={22} />
      </span>
      <div>
        <h2>홈 화면에 추가하면 바로 들어올 수 있어요</h2>
        <p>
          오른쪽 위 <b>⋯</b> → <b>홈 화면에 추가하기</b>를 눌러 보세요
        </p>
      </div>
      <button type="button" className="growthClose" aria-label="안내 닫기" onClick={onClose}>
        <X size={18} />
      </button>
    </section>
  );
}

/** 기능성 알림 동의. 복돈을 한 번이라도 받아 본 뒤에만 보인다(앱을 써 보기 전에 동의부터 받지 않는다). */
function NotificationPromptCard({
  busy,
  loading,
  onAgree,
  onClose,
}: {
  busy: boolean;
  loading: boolean;
  onAgree: () => void;
  onClose: () => void;
}) {
  return (
    <section className="growthCard growthCard--notification" aria-label="복돈 알림 받기">
      <span className="growthIcon" aria-hidden="true">
        <BellRing size={22} />
      </span>
      <div>
        <h2>매일 저녁 8시에 복돈 도착을 알려드릴까요?</h2>
        <p>동전쥐가 모아 온 복돈은 {getRewardMaxAccumulationHours()}시간까지만 쌓여요</p>
        <Button size="medium" disabled={busy || loading} onClick={onAgree}>
          {loading ? '처리 중' : '알림 받기'}
        </Button>
      </div>
      <button type="button" className="growthClose" aria-label="알림 안내 닫기" onClick={onClose}>
        <X size={18} />
      </button>
    </section>
  );
}

function FriendInviteCard({
  status,
  jarBlocked,
  busy,
  loading,
  onClick,
}: {
  status: ReturnType<typeof getFriendInviteStatus>;
  jarBlocked: boolean;
  busy: boolean;
  loading: boolean;
  onClick: () => void;
}) {
  const rewardLeft = status.available && !jarBlocked;
  const note = !status.available
    ? status.blockedBy === 'total_limit'
      ? `초대 복돈 ${FRIEND_INVITE_TOTAL_LIMIT}번을 모두 받았어요`
      : '오늘 초대 복돈을 받았어요 · 내일 또 받을 수 있어요'
    : jarBlocked
      ? '항아리를 비운 뒤에 초대 복돈을 받을 수 있어요'
      : `하루 ${FRIEND_INVITE_DAILY_LIMIT}번 · 지금까지 ${status.totalCount}/${FRIEND_INVITE_TOTAL_LIMIT}번 받았어요`;

  return (
    <section className="inviteCard" aria-label="친구 초대">
      <div className="inviteHead">
        <span className="inviteIcon" aria-hidden="true">
          <Share2 size={24} />
        </span>
        <div>
          <h2>친구에게 돈항아리 알려주기</h2>
          <p>링크를 보내면 복돈 {formatCoin(FRIEND_INVITE_REWARD)}을 드려요</p>
        </div>
      </div>
      <p className="inviteNote">{note}</p>
      <Button size="large" display="block" disabled={busy || loading} onClick={onClick}>
        {loading ? '처리 중' : rewardLeft ? `친구에게 보내고 ${formatCoin(FRIEND_INVITE_REWARD)} 받기` : '친구에게 링크 보내기'}
      </Button>
    </section>
  );
}

type MissionRowProps = {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel: string;
  disabled: boolean;
  loading: boolean;
  onClick: () => void;
  /** 설명 아래에 붙는 보조 동작(예: 보초 동전쥐 부르기). */
  extra?: React.ReactNode;
};

function MissionRow({ icon, title, description, actionLabel, disabled, loading, onClick, extra }: MissionRowProps) {
  return (
    <article className="missionRow">
      <div className="missionIcon" aria-hidden="true">
        {icon}
      </div>
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
        {extra}
      </div>
      <Button size="small" disabled={disabled || loading} onClick={onClick}>
        {loading ? '처리 중' : actionLabel}
      </Button>
    </article>
  );
}

function VisitMissionLine({ status }: { status: VisitMissionStatus }) {
  return (
    <p className={status.doneToday ? 'visitMission done' : 'visitMission'} role="status">
      {status.doneToday ? <BadgeCheck size={18} aria-hidden="true" /> : <ShieldCheck size={18} aria-hidden="true" />}
      <span>
        {status.doneToday
          ? '오늘 보초 동전쥐를 불렀어요'
          : '오늘 한 곳 둘러보고 오면 보초 동전쥐가 1시간 지켜 줘요(하루 1번)'}
      </span>
    </p>
  );
}

function GuardArrivedModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="보초 동전쥐가 왔어요" onClose={onClose} centered>
      <div className="rewardEvent rewardEvent--guard guardArrived">
        <div className="rewardStage" aria-hidden="true">
          <CharacterVisual type="guard" />
        </div>
        <p>지금부터 1시간 동안 고양이와 도둑쥐를 막아 줘요</p>
        <Button size="large" onClick={onClose}>
          확인
        </Button>
      </div>
    </Modal>
  );
}

function getReasonLabel(reason: string) {
  switch (reason) {
    case 'claim':
      return '자동 적립 수령';
    case 'super_mouse':
      return '슈퍼 동전쥐';
    case 'golden_jar':
      return '황금항아리';
    case 'obstacle_event':
      return '방해 이벤트 해결';
    case 'friend_invite':
      return '친구 초대 복돈';
    case 'jar_completed':
      return '돈항아리 완성';
    case 'daily_check_in':
      return '오늘 출석 보상';
    case 'jar_repaired':
      return '새 항아리 교체';
    case 'promotion_point':
      return '토스 포인트 지급';
    default:
      return '복돈 적립';
  }
}

function getObstacleCopy(
  event: ReturnType<typeof getCurrentObstacleEvent>,
  protectionActive: boolean,
  state: RewardState,
  adFeaturesVisible: boolean,
  now: number,
) {
  if (protectionActive) {
    return {
      icon: <Timer size={22} />,
      title: '보초 동전쥐가 지켜보는 중',
      description: `남은 시간 ${formatProtectionRemaining(state.obstacleSafeUntil, now)} · 고양이와 도둑쥐가 오지 않아요`,
      actionLabel: '안전',
    };
  }

  if (event === 'cat_nap') {
    return {
      icon: <Cat size={22} />,
      title: '고양이가 길목에서 낮잠 중',
      description: adFeaturesVisible
        ? '동전쥐가 8분 뒤에 돌아와요. 광고를 보면 보초쥐가 1시간 동안 길을 열어요.'
        : '동전쥐가 8분 뒤에 돌아와요. 조금만 기다려 주세요.',
      actionLabel: adFeaturesVisible ? '보초쥐 부르기' : '기다리는 중',
    };
  }

  if (event === 'coin_thief') {
    return {
      icon: <ShieldCheck size={22} />,
      title: '도둑쥐가 복돈을 노리고 있어요',
      description: adFeaturesVisible
        ? '그냥 두면 다음 복돈이 줄어요. 광고 보고 보초를 세우면 1시간 동안 막아요.'
        : '다음 복돈이 조금 줄 수 있어요. 곧 지나가요.',
      actionLabel: adFeaturesVisible ? '보초 세우기' : '지나가는 중',
    };
  }

  return null;
}

function getHeroGuide({
  jarBroken,
  jarRepairReady,
  jarRepairRemainingMs,
  jarFull,
  pendingCoins,
  obstacleEvent,
  promotionSuspended,
  adFeaturesVisible,
}: {
  jarBroken: boolean;
  jarRepairReady: boolean;
  jarRepairRemainingMs: number;
  jarFull: boolean;
  pendingCoins: number;
  obstacleEvent: ReturnType<typeof getCurrentObstacleEvent>;
  promotionSuspended: boolean;
  adFeaturesVisible: boolean;
}) {
  if (jarBroken) {
    return jarRepairReady
      ? {
          title: '새 항아리를 받을 차례예요',
          description: '새 항아리로 바꿔야 다시 복돈을 모을 수 있어요.',
        }
      : {
          title: '항아리를 바꾸다 깨뜨려버렸어요',
          description: adFeaturesVisible
            ? `다시 준비하는 데 ${formatDuration(jarRepairRemainingMs)} 걸려요. 광고를 보면 바로 새 항아리로 바꿀 수 있어요.`
            : '아래 버튼을 누르면 새 항아리로 바꿔요.',
        };
  }

  if (jarFull) {
    return promotionSuspended
      ? {
          title: '지금은 포인트 받기를 쉬어요',
          description: '포인트 지급이 다시 열리면 모아둔 복돈으로 바로 받을 수 있어요.',
        }
      : {
          title: '항아리가 가득 찼어요',
          description: adFeaturesVisible
            ? '광고를 보고 항아리를 비우면 토스 포인트 지급을 요청하고 새 항아리로 다시 모아요.'
            : '항아리를 비우면 토스 포인트 지급을 요청하고 새 항아리로 다시 모아요.',
        };
  }

  if (obstacleEvent === 'coin_thief' && adFeaturesVisible) {
    return {
      title: '다음 복돈이 줄어들 수 있어요',
      description: '아래에서 광고 보고 보초를 세우면 1시간 동안 도둑쥐를 막아요.',
    };
  }

  if (obstacleEvent === 'cat_nap' && adFeaturesVisible) {
    return {
      title: '동전쥐가 늦게 돌아오고 있어요',
      description: '아래에서 광고 보고 보초쥐를 부르면 1시간 동안 고양이를 피해요.',
    };
  }

  if (pendingCoins > 0) {
    return {
      title: '받을 복돈이 도착했어요',
      description: '동전쥐에게 복돈을 받아 항아리를 채워요.',
    };
  }

  return {
    title: '시간이 지나면 복돈이 쌓여요',
    description: `동전쥐가 돌아오면 복돈을 받고, 최대 ${getRewardMaxAccumulationHours()}시간까지 쌓여요.`,
  };
}
