export const REWARDED_AD_GROUP_ID = import.meta.env.VITE_REWARDED_AD_GROUP_ID ?? '';
export const FEED_AD_GROUP_ID = import.meta.env.VITE_FEED_AD_GROUP_ID ?? '';
export const BANNER_AD_GROUP_ID = import.meta.env.VITE_BANNER_AD_GROUP_ID ?? '';
export const CONTACTS_VIRAL_MODULE_ID =
  import.meta.env.VITE_CONTACTS_VIRAL_MODULE_ID ?? 'ceb100da-952f-4a8d-868d-a7596ec65067';

export function hasRewardedAdGroupId() {
  return REWARDED_AD_GROUP_ID.trim().length > 0;
}

export function hasFeedAdGroupId() {
  return FEED_AD_GROUP_ID.trim().length > 0;
}

export function hasBannerAdGroupId() {
  return BANNER_AD_GROUP_ID.trim().length > 0;
}
