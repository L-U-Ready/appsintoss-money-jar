export const CONVERSION_EVENT_NAMES = [
  'jar_progress_reached_1000',
  'reward_claim_started',
  'reward_claim_completed',
  'ad_watch_for_reward_started',
  'ad_watch_for_reward_completed',
  'reward_claim_blocked',
  'friend_invite_shared',
  'review_requested',
  'other_app_opened',
  'home_shortcut_prompt_shown',
  'notification_agreed',
] as const;

export type ConversionEventName = (typeof CONVERSION_EVENT_NAMES)[number];

export type ConversionEventPayload = Record<string, string | number | boolean | null | undefined>;

export function createConversionEventLogParams(
  eventName: ConversionEventName,
  params: ConversionEventPayload = {},
) {
  return {
    log_name: eventName,
    log_type: 'event',
    params: {
      event_name: eventName,
      ...params,
    },
  } as const;
}

export function getJarProgressReachedEventKey(state: {
  coins: number;
  jarGoal: number;
  completedJars: number;
}) {
  if (state.coins < state.jarGoal) {
    return null;
  }

  return `${state.completedJars}:${state.jarGoal}`;
}

export function getJarProgressReachedStorageKey(userHash: string) {
  return `money-jar:conversion:jar_progress_reached_1000:${userHash}`;
}
