// 자연 유입을 늘리는 안내 카드(홈 화면 바로가기, 기능성 알림 동의)를 언제 띄울지 정하는 규칙.
// 앱인토스 인앱 광고 가이드 '자연 유입 방문자 늘리기' 2-3, 2-4:
// - 바로가기·알림 동의는 사용자가 앱을 써 보고 좋다고 느낀 직후에 안내한다.
// - 앱을 써 보기도 전에 알림 동의부터 받지 않는다.

export const HOME_SHORTCUT_PROMPT_STORAGE_KEY = 'money-jar:home-shortcut-prompt';
export const NOTIFICATION_PROMPT_STORAGE_KEY = 'money-jar:notification-prompt';

/** 알림 카드를 닫거나 거절하면 이 기간 동안 다시 띄우지 않는다. */
export const NOTIFICATION_PROMPT_SNOOZE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/** 핵심 기능을 한 번이라도 써서 결과(복돈)를 받아 본 사용자인지. 적립 내역이 있으면 써 본 것이다. */
export function hasUsedCoreFeature(ledger: readonly unknown[]) {
  return ledger.length > 0;
}

export type HomeShortcutPromptState = {
  /** 사용자가 닫았으면 다시 띄우지 않는다. */
  dismissed: boolean;
  /** 마지막으로 띄운 날(Asia/Seoul YYYY-MM-DD). 하루에 한 번만 띄운다. */
  lastShownDate: string | null;
};

const EMPTY_SHORTCUT_PROMPT: HomeShortcutPromptState = { dismissed: false, lastShownDate: null };

export function parseHomeShortcutPromptState(raw: string | null | undefined): HomeShortcutPromptState {
  if (raw == null || raw.length === 0) {
    return EMPTY_SHORTCUT_PROMPT;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<HomeShortcutPromptState>;
    return {
      dismissed: parsed.dismissed === true,
      lastShownDate: typeof parsed.lastShownDate === 'string' ? parsed.lastShownDate : null,
    };
  } catch {
    return EMPTY_SHORTCUT_PROMPT;
  }
}

/**
 * 바로가기 안내는 '방금 복돈을 받은' 순간에만 띄운다. 앱을 열자마자는 띄우지 않는다.
 * 닫았으면 다시 띄우지 않고, 닫지 않고 지나쳤어도 하루에 한 번까지만 띄운다.
 */
export function shouldOfferHomeShortcut(prompt: HomeShortcutPromptState, today: string, justGotResult: boolean) {
  return justGotResult && !prompt.dismissed && prompt.lastShownDate !== today;
}

export function markHomeShortcutShown(prompt: HomeShortcutPromptState, today: string): HomeShortcutPromptState {
  return { ...prompt, lastShownDate: today };
}

export function dismissHomeShortcut(prompt: HomeShortcutPromptState): HomeShortcutPromptState {
  return { ...prompt, dismissed: true };
}

export type NotificationPromptState = {
  /** 동의했거나 이미 동의한 상태면 카드를 다시 띄우지 않는다. */
  agreed: boolean;
  /** 닫거나 거절했으면 이 시각까지 띄우지 않는다(ISO). */
  snoozedUntil: string | null;
};

const EMPTY_NOTIFICATION_PROMPT: NotificationPromptState = { agreed: false, snoozedUntil: null };

export function parseNotificationPromptState(raw: string | null | undefined): NotificationPromptState {
  if (raw == null || raw.length === 0) {
    return EMPTY_NOTIFICATION_PROMPT;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<NotificationPromptState>;
    const snoozedUntil =
      typeof parsed.snoozedUntil === 'string' && Number.isFinite(Date.parse(parsed.snoozedUntil))
        ? parsed.snoozedUntil
        : null;
    return { agreed: parsed.agreed === true, snoozedUntil };
  } catch {
    return EMPTY_NOTIFICATION_PROMPT;
  }
}

export function shouldShowNotificationPrompt({
  templateReady,
  usedCoreFeature,
  prompt,
  now,
}: {
  /** 발송 템플릿 코드(VITE_NOTIFICATION_TEMPLATE_CODE)가 있는지. 없으면 동의를 받아도 보낼 수 없다. */
  templateReady: boolean;
  usedCoreFeature: boolean;
  prompt: NotificationPromptState;
  now: number;
}) {
  if (!templateReady || !usedCoreFeature || prompt.agreed) {
    return false;
  }

  return prompt.snoozedUntil == null || Date.parse(prompt.snoozedUntil) <= now;
}

export function snoozeNotificationPrompt(prompt: NotificationPromptState, now: number): NotificationPromptState {
  return { ...prompt, snoozedUntil: new Date(now + NOTIFICATION_PROMPT_SNOOZE_DAYS * DAY_MS).toISOString() };
}

export function markNotificationAgreed(prompt: NotificationPromptState): NotificationPromptState {
  return { ...prompt, agreed: true, snoozedUntil: null };
}

/**
 * 공유 링크 미리보기(OG) 이미지 URL. 문서상 `https://`로 시작하는 절대 경로만 받는다.
 * 그 밖의 값이면 넘기지 않아 토스 기본 미리보기로 공유된다.
 */
export function getShareOgImageUrl(raw: string | null | undefined) {
  const value = raw?.trim() ?? '';
  return /^https:\/\/[^\s]+$/.test(value) ? value : undefined;
}
