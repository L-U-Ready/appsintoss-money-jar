import assert from 'node:assert/strict';
import {
  cancelVisitMission,
  completeVisitMission,
  formatProtectionRemaining,
  getVisitMissionStatus,
  startVisitMission,
} from '../src/visit-mission.ts';
import { getActiveObstacleEvent, isObstacleSafe } from '../src/reward-events.ts';

const HOUR = 60 * 60 * 1000;
const today = '2026-12-15';
const now = Date.parse('2026-12-15T03:00:00Z');
const empty = { visitMissionDate: null, visitMissionPendingAt: null, obstacleSafeUntil: null as string | null };

assert.deepEqual(getVisitMissionStatus(empty, today), { doneToday: false, pending: false });

// 누르면 '나갔다 오는 중'만 저장하고, 보호는 아직 켜지 않는다.
const started = startVisitMission(empty, today, now);
assert.equal(started.started, true);
assert.equal(started.progress.visitMissionPendingAt, new Date(now).toISOString());
assert.equal(started.progress.obstacleSafeUntil, null);
assert.equal(getVisitMissionStatus(started.progress, today).pending, true);

// 돌아오지 않았으면(나간 표시가 없으면) 아무 일도 없다.
const notLeft = completeVisitMission(empty, today, now);
assert.equal(notLeft.completed, false);
assert.equal(notLeft.progress, empty);

// 돌아오면 바로 1시간 보호.
const back = now + 5 * 60 * 1000;
const done = completeVisitMission(started.progress, today, back);
assert.equal(done.completed, true);
assert.equal(done.progress.visitMissionDate, today);
assert.equal(done.progress.visitMissionPendingAt, null);
assert.equal(done.progress.obstacleSafeUntil, new Date(back + HOUR).toISOString());
const safeState = { ...done.progress, obstacleEvent: 'coin_thief', obstacleEventStartedAt: new Date(back).toISOString() } as unknown as Parameters<
  typeof isObstacleSafe
>[0];
assert.equal(isObstacleSafe(safeState, back + HOUR - 1000), true);
assert.equal(isObstacleSafe(safeState, back + HOUR), false);
// 보호 중에는 방해 이벤트가 화면에 나오지 않는다.
assert.equal(getActiveObstacleEvent(safeState, back + 10 * 60 * 1000), null);
assert.equal(getVisitMissionStatus(done.progress, today).doneToday, true);

// 하루 1회: 같은 날 다시 눌러도 시작하지 않고, 남은 표시가 있어도 다시 켜지 않는다.
assert.equal(startVisitMission(done.progress, today, back + 1000).started, false);
const stale = { ...done.progress, visitMissionPendingAt: new Date(back).toISOString(), obstacleSafeUntil: null };
const again = completeVisitMission(stale, today, back + 2 * HOUR);
assert.equal(again.completed, false);
assert.equal(again.progress.visitMissionPendingAt, null);
assert.equal(again.progress.obstacleSafeUntil, null);

// 이미 보호 중이면 더하지 않는다: 남은 시간이 1시간보다 짧으면 1시간으로 맞춘다.
const shortSafe = { ...started.progress, obstacleSafeUntil: new Date(back + 10 * 60 * 1000).toISOString() };
assert.equal(completeVisitMission(shortSafe, today, back).progress.obstacleSafeUntil, new Date(back + HOUR).toISOString());
// 더 길게 남았으면 그대로 둔다.
const longSafe = { ...started.progress, obstacleSafeUntil: new Date(back + 90 * 60 * 1000).toISOString() };
assert.equal(completeVisitMission(longSafe, today, back).progress.obstacleSafeUntil, longSafe.obstacleSafeUntil);

// 날짜 넘김: 다음 날에는 다시 시작하고 받을 수 있다.
const tomorrow = '2026-12-16';
const nextNow = now + 24 * HOUR;
const nextStart = startVisitMission(done.progress, tomorrow, nextNow);
assert.equal(nextStart.started, true);
const nextDone = completeVisitMission(nextStart.progress, tomorrow, nextNow + 1000);
assert.equal(nextDone.completed, true);
assert.equal(nextDone.progress.visitMissionDate, tomorrow);
// 자정 전에 나가 자정 뒤에 돌아오면 돌아온 날로 센다.
const lateStart = startVisitMission(empty, today, now);
assert.equal(completeVisitMission(lateStart.progress, tomorrow, nextNow).progress.visitMissionDate, tomorrow);

// 이동 실패 시 표시를 지운다.
assert.equal(cancelVisitMission(started.progress).visitMissionPendingAt, null);
assert.equal(cancelVisitMission(empty), empty);

// 남은 시간 표시.
assert.equal(formatProtectionRemaining(new Date(now + HOUR).toISOString(), now), '1:00:00');
assert.equal(formatProtectionRemaining(new Date(now + 59 * 60 * 1000 + 12 * 1000).toISOString(), now), '59:12');
assert.equal(formatProtectionRemaining(new Date(now - 1000).toISOString(), now), '00:00');
assert.equal(formatProtectionRemaining(null, now), '00:00');

console.log('visit mission tests passed');
