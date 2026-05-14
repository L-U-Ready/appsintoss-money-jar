export const REWARDED_AD_GROUP_ID = import.meta.env.VITE_REWARDED_AD_GROUP_ID ?? '';
export const CONTACTS_VIRAL_MODULE_ID =
  import.meta.env.VITE_CONTACTS_VIRAL_MODULE_ID ?? 'ceb100da-952f-4a8d-868d-a7596ec65067';

export function hasRewardedAdGroupId() {
  return REWARDED_AD_GROUP_ID.trim().length > 0;
}
