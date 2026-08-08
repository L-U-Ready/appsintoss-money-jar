export const REWARDED_AD_GROUP_ID = import.meta.env.VITE_REWARDED_AD_GROUP_ID ?? '';
export const FEED_AD_GROUP_ID = import.meta.env.VITE_FEED_AD_GROUP_ID ?? '';
export const BANNER_AD_GROUP_ID = import.meta.env.VITE_BANNER_AD_GROUP_ID ?? '';
export const PROMOTION_CODE = import.meta.env.VITE_PROMOTION_CODE ?? '';
export const PROMOTION_REWARD_AMOUNT = Number(import.meta.env.VITE_PROMOTION_REWARD_AMOUNT ?? 5);
export const CONTACTS_VIRAL_MODULE_ID =
  import.meta.env.VITE_CONTACTS_VIRAL_MODULE_ID ?? (import.meta.env.DEV ? '032ea13a-f747-49fb-86c8-e28d0992c8e7' : '');
export const NOTIFICATION_TEMPLATE_CODE =
  import.meta.env.VITE_NOTIFICATION_TEMPLATE_CODE ?? (import.meta.env.DEV ? 'NOTIF_TEMPLATE_001' : '');

export function hasRewardedAdGroupId() {
  return REWARDED_AD_GROUP_ID.trim().length > 0;
}

export function hasFeedAdGroupId() {
  return FEED_AD_GROUP_ID.trim().length > 0;
}

export function hasBannerAdGroupId() {
  return BANNER_AD_GROUP_ID.trim().length > 0;
}

export function hasPromotionCode() {
  return PROMOTION_CODE.trim().length > 0 && Number.isFinite(PROMOTION_REWARD_AMOUNT) && PROMOTION_REWARD_AMOUNT > 0;
}

export function hasContactsViralModuleId() {
  return CONTACTS_VIRAL_MODULE_ID.trim().length > 0;
}

export function hasNotificationTemplateCode() {
  return NOTIFICATION_TEMPLATE_CODE.trim().length > 0;
}
