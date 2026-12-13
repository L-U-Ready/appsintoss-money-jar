// 친구 초대(미니앱 공유 링크) 보상 규칙.
// 보상은 토스 포인트가 아니라 앱 안 재화(복돈)로만 준다. 포인트 지급 비용을 늘리지 않기 위해서다.
//
// 공유 시트(Share.sendMessage)는 사용자가 취소해도 resolve되어 실제로 보냈는지 알 수 없다.
// 그래서 횟수를 하루 1번, 누적 30번으로 묶는다. 금액은 오너 결정으로 100닢(예전 공유 보상 300닢보다 적다).

export const FRIEND_INVITE_REWARD = 100;
export const FRIEND_INVITE_DAILY_LIMIT = 1;
export const FRIEND_INVITE_TOTAL_LIMIT = 30;

export type FriendInviteProgress = {
  friendInviteDate: string | null;
  friendInvitesToday: number;
  friendInviteTotal: number;
};

export type FriendInviteStatus = {
  todayCount: number;
  totalCount: number;
  remainingToday: number;
  remainingTotal: number;
  available: boolean;
  blockedBy: 'daily_limit' | 'total_limit' | null;
};

export function getFriendInviteStatus(progress: FriendInviteProgress, today: string): FriendInviteStatus {
  const todayCount = progress.friendInviteDate === today ? Math.max(progress.friendInvitesToday, 0) : 0;
  const totalCount = Math.max(progress.friendInviteTotal, 0);
  const remainingTotal = Math.max(FRIEND_INVITE_TOTAL_LIMIT - totalCount, 0);
  const remainingToday = Math.min(Math.max(FRIEND_INVITE_DAILY_LIMIT - todayCount, 0), remainingTotal);
  const blockedBy = remainingTotal <= 0 ? 'total_limit' : remainingToday <= 0 ? 'daily_limit' : null;

  return {
    todayCount,
    totalCount,
    remainingToday,
    remainingTotal,
    available: blockedBy == null,
    blockedBy,
  };
}

export function recordFriendInvite<T extends FriendInviteProgress>(progress: T, today: string): T {
  const status = getFriendInviteStatus(progress, today);

  return {
    ...progress,
    friendInviteDate: today,
    friendInvitesToday: status.todayCount + 1,
    friendInviteTotal: status.totalCount + 1,
  };
}

/** 오늘 몇 번째 초대인지로 원장 키를 만든다. 같은 초대가 두 번 들어와도 한 번만 적립된다. */
export function getFriendInviteRewardKey(today: string, todayCount: number) {
  return `${today}:friend_invite:${todayCount + 1}`;
}

/** 예전 버전(하루 1회 `${날짜}:friend_invite`)에서 저장된 기록을 새 카운터로 옮긴다. */
export function migrateFriendInviteProgress(
  saved: Partial<FriendInviteProgress>,
  ledger: { reason: string; rewardKey: string }[],
  today: string,
): FriendInviteProgress {
  if (typeof saved.friendInviteTotal === 'number') {
    return {
      friendInviteDate: saved.friendInviteDate ?? null,
      friendInvitesToday: saved.friendInvitesToday ?? 0,
      friendInviteTotal: saved.friendInviteTotal,
    };
  }

  const legacyInvites = ledger.filter((item) => item.reason === 'friend_invite');
  const invitedToday = legacyInvites.filter((item) => item.rewardKey.startsWith(`${today}:friend_invite`)).length;

  return {
    friendInviteDate: invitedToday > 0 ? today : null,
    friendInvitesToday: invitedToday,
    friendInviteTotal: legacyInvites.length,
  };
}
