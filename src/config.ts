export const REWARDED_AD_GROUP_ID = import.meta.env.VITE_REWARDED_AD_GROUP_ID ?? '';
export const FEED_AD_GROUP_ID = import.meta.env.VITE_FEED_AD_GROUP_ID ?? '';
export const BANNER_AD_GROUP_ID = import.meta.env.VITE_BANNER_AD_GROUP_ID ?? '';
export const PROMOTION_CODE = import.meta.env.VITE_PROMOTION_CODE ?? '';
export const PROMOTION_REWARD_AMOUNT = Number(import.meta.env.VITE_PROMOTION_REWARD_AMOUNT ?? 5);
export const NOTIFICATION_TEMPLATE_CODE =
  import.meta.env.VITE_NOTIFICATION_TEMPLATE_CODE ?? (import.meta.env.DEV ? 'NOTIF_TEMPLATE_001' : '');

/**
 * 공유 링크 미리보기(OG) 이미지. Share.createLink의 ogImageUrl은 외부(카카오톡 등)에서 가져갈 수 있는
 * https 절대 URL이어야 해서, 미니앱 번들(public/)로는 안 되고 공개 호스팅 주소가 필요하다.
 * 기본값은 OG 이미지 공개 저장소(L-U-Ready/appsintoss-og)에 올린 파일. 원본은 assets/og(번들에는 넣지 않음). 다른 곳에 올렸으면 .env로 바꾼다.
 */
export const DEFAULT_SHARE_OG_IMAGE_URL =
  'https://raw.githubusercontent.com/L-U-Ready/appsintoss-og/main/og/money-jar.png';
export const SHARE_OG_IMAGE_URL = import.meta.env.VITE_SHARE_OG_IMAGE_URL ?? DEFAULT_SHARE_OG_IMAGE_URL;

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

export function hasNotificationTemplateCode() {
  return NOTIFICATION_TEMPLATE_CODE.trim().length > 0;
}
