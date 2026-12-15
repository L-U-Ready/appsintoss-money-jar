import assert from 'node:assert/strict';
import {
  getGuardTickets,
  getVisitMissionStatus,
  GUARD_TICKET_MAX,
  grantVisitMissionTicket,
  spendGuardTicket,
} from '../src/visit-mission.ts';
import { isObstacleSafe, getObstacleSafeRemainingMinutes } from '../src/reward-events.ts';

const empty = { visitMissionDate: null, guardTickets: 0, obstacleSafeUntil: null as string | null };

// 처음에는 받을 수 있다.
assert.deepEqual(getVisitMissionStatus(empty, '2026-12-15'), {
  rewardedToday: false,
  tickets: 0,
  available: true,
  blockedBy: null,
});

// 하루 1회: 누르면 1개 받고, 같은 날 다시 눌러도 안 준다.
const first = grantVisitMissionTicket(empty, '2026-12-15');
assert.equal(first.granted, true);
assert.equal(first.progress.guardTickets, 1);
assert.equal(first.progress.visitMissionDate, '2026-12-15');
assert.equal(getVisitMissionStatus(first.progress, '2026-12-15').rewardedToday, true);

const again = grantVisitMissionTicket(first.progress, '2026-12-15');
assert.equal(again.granted, false);
assert.equal(again.blockedBy, 'rewarded_today');
assert.equal(again.progress, first.progress);

// 같은 날 보초 동전쥐을 써도 오늘은 다시 받을 수 없다.
const spentToday = spendGuardTicket(first.progress, Date.parse('2026-12-15T03:00:00Z'));
assert.equal(spentToday.used, true);
assert.equal(grantVisitMissionTicket(spentToday.progress, '2026-12-15').granted, false);

// 보유 상한: 다음 날이라도 이미 1개 있으면 더 주지 않는다.
assert.equal(GUARD_TICKET_MAX, 1);
const nextDayFull = grantVisitMissionTicket(first.progress, '2026-12-16');
assert.equal(nextDayFull.granted, false);
assert.equal(nextDayFull.blockedBy, 'ticket_full');
assert.equal(getVisitMissionStatus(first.progress, '2026-12-16').available, false);

// 날짜 넘김: 쓴 뒤 자정이 지나면 다시 받을 수 있다.
const nextDay = grantVisitMissionTicket(spentToday.progress, '2026-12-16');
assert.equal(nextDay.granted, true);
assert.equal(nextDay.progress.guardTickets, 1);
assert.equal(nextDay.progress.visitMissionDate, '2026-12-16');

// 사용 시 보호 1시간: 광고 보호와 같은 효과.
const now = Date.parse('2026-12-15T03:00:00Z');
const used = spendGuardTicket(first.progress, now);
assert.equal(used.used, true);
assert.equal(used.progress.guardTickets, 0);
assert.equal(used.progress.obstacleSafeUntil, '2026-12-15T04:00:00.000Z');
const safeState = used.progress as unknown as Parameters<typeof isObstacleSafe>[0];
assert.equal(isObstacleSafe(safeState, now + 59 * 60 * 1000), true);
assert.equal(getObstacleSafeRemainingMinutes(safeState, now), 60);
assert.equal(isObstacleSafe(safeState, now + 60 * 60 * 1000), false);

// 보초 동전쥐이 없으면 쓸 수 없고 상태도 그대로다.
const none = spendGuardTicket(empty, now);
assert.equal(none.used, false);
assert.equal(none.progress, empty);

// 저장값이 이상해도 0~1 사이로 읽는다.
assert.equal(getGuardTickets({ guardTickets: 5 }), 1);
assert.equal(getGuardTickets({ guardTickets: -2 }), 0);
assert.equal(getGuardTickets({}), 0);
assert.equal(getGuardTickets({ guardTickets: Number.NaN }), 0);

console.log('visit mission tests passed');
