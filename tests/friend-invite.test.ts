import assert from 'node:assert/strict';
import {
  FRIEND_INVITE_DAILY_LIMIT,
  FRIEND_INVITE_REWARD,
  FRIEND_INVITE_TOTAL_LIMIT,
  getFriendInviteRewardKey,
  getFriendInviteStatus,
  migrateFriendInviteProgress,
  recordFriendInvite,
} from '../src/friend-invite.ts';

// 보상은 복돈이고, 하루 1번이라 예전 공유 보상(하루 1번 300닢)과 비용이 같다.
assert.equal(FRIEND_INVITE_REWARD, 300);
assert.equal(FRIEND_INVITE_DAILY_LIMIT, 1);
assert.equal(FRIEND_INVITE_TOTAL_LIMIT, 30);

const fresh = { friendInviteDate: null, friendInvitesToday: 0, friendInviteTotal: 0 };
const today = '2026-12-13';
const tomorrow = '2026-12-14';

let status = getFriendInviteStatus(fresh, today);
assert.equal(status.available, true);
assert.equal(status.blockedBy, null);
assert.equal(status.remainingToday, 1);

// 하루 한 번 받으면 그날은 더 못 받는다.
const afterOne = recordFriendInvite(fresh, today);
assert.deepEqual(afterOne, { friendInviteDate: today, friendInvitesToday: 1, friendInviteTotal: 1 });
status = getFriendInviteStatus(afterOne, today);
assert.equal(status.available, false);
assert.equal(status.blockedBy, 'daily_limit');

// 다음 날이 되면 오늘 횟수는 0부터 다시 센다. 누적은 이어진다.
status = getFriendInviteStatus(afterOne, tomorrow);
assert.equal(status.available, true);
assert.equal(status.todayCount, 0);
assert.equal(status.totalCount, 1);
const nextDay = recordFriendInvite(afterOne, tomorrow);
assert.deepEqual(nextDay, { friendInviteDate: tomorrow, friendInvitesToday: 1, friendInviteTotal: 2 });

// 누적 한도에 닿으면 날이 바뀌어도 더 못 받는다.
const maxed = { friendInviteDate: '2026-12-01', friendInvitesToday: 1, friendInviteTotal: FRIEND_INVITE_TOTAL_LIMIT };
status = getFriendInviteStatus(maxed, today);
assert.equal(status.available, false);
assert.equal(status.blockedBy, 'total_limit');
assert.equal(status.remainingToday, 0);

// 다른 필드는 그대로 두고 카운터만 바꾼다.
const withOther = recordFriendInvite({ ...fresh, coins: 120 }, today);
assert.equal(withOther.coins, 120);

// 원장 키는 날짜와 그날 몇 번째인지로 정해진다. 예전 키(`날짜:friend_invite`)와 겹치지 않는다.
assert.equal(getFriendInviteRewardKey(today, 0), '2026-12-13:friend_invite:1');
assert.notEqual(getFriendInviteRewardKey(today, 0), `${today}:friend_invite`);

// 예전 버전에서 오늘 이미 공유 보상을 받았으면 오늘은 받은 것으로 옮긴다.
const legacyLedger = [
  { reason: 'friend_invite', rewardKey: `${today}:friend_invite` },
  { reason: 'claim', rewardKey: '2026-12-13T01:00:00.000Z:claim' },
  { reason: 'friend_invite', rewardKey: '2026-12-10:friend_invite' },
];
assert.deepEqual(migrateFriendInviteProgress({}, legacyLedger, today), {
  friendInviteDate: today,
  friendInvitesToday: 1,
  friendInviteTotal: 2,
});
assert.equal(getFriendInviteStatus(migrateFriendInviteProgress({}, legacyLedger, today), today).available, false);

// 예전에 공유한 적이 없으면 0부터.
assert.deepEqual(migrateFriendInviteProgress({}, [], today), {
  friendInviteDate: null,
  friendInvitesToday: 0,
  friendInviteTotal: 0,
});

// 이미 새 형식으로 저장돼 있으면 원장을 다시 세지 않는다(원장은 40개까지만 남는다).
assert.deepEqual(
  migrateFriendInviteProgress({ friendInviteDate: '2026-12-12', friendInvitesToday: 1, friendInviteTotal: 12 }, legacyLedger, today),
  { friendInviteDate: '2026-12-12', friendInvitesToday: 1, friendInviteTotal: 12 },
);

console.log('friend invite tests passed');
