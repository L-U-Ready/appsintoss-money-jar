// 방문 미션: '함께 보면 좋은 미니앱' 영역에서 앱을 눌러 이동하면 하루 1번 무료 보초 동전쥐(광고 없는 보호 1회)을 준다.
//
// 운영정책 2-2(2026-11-30 완화 공지): 자사 미니앱 이동은 명시적 홍보 영역이나 '방문 미션'처럼
// 사용자가 스스로 고르는 경우만 허용된다. 그래서 이동은 사용자가 영역에서 직접 누를 때만 일어난다.
//
// 다른 앱에 실제로 들어갔는지는 알 수 없으므로 누른 시점에 지급한다. 대신 같은 날(서울 자정 기준)에는
// 다시 주지 않고, 보유는 최대 1개다. 보초 동전쥐은 토스 포인트나 복돈이 아니라, 광고를 보면 얻는
// '1시간 동안 방해 이벤트 없음' 보호를 광고 없이 1번 쓰게 해 주는 아이템이다.

export const VISIT_MISSION_DAILY_LIMIT = 1;
export const GUARD_TICKET_MAX = 1;
export const GUARD_TICKET_SAFE_HOURS = 1;

export type VisitMissionProgress = {
  /** 마지막으로 방문 미션 보초 동전쥐을 받은 날(YYYY-MM-DD, 서울). */
  visitMissionDate: string | null;
  /** 보유한 무료 보초 동전쥐(광고 없는 보호 1회) 수(0~GUARD_TICKET_MAX). */
  guardTickets: number;
};

export type VisitMissionStatus = {
  rewardedToday: boolean;
  tickets: number;
  /** 지금 눌러 이동하면 보초 동전쥐을 받을 수 있는지. */
  available: boolean;
  blockedBy: 'rewarded_today' | 'ticket_full' | null;
};

export function getGuardTickets(progress: Partial<VisitMissionProgress>) {
  const tickets = Number.isFinite(progress.guardTickets) ? Math.floor(progress.guardTickets as number) : 0;
  return Math.min(Math.max(tickets, 0), GUARD_TICKET_MAX);
}

export function getVisitMissionStatus(progress: VisitMissionProgress, today: string): VisitMissionStatus {
  const tickets = getGuardTickets(progress);
  const rewardedToday = progress.visitMissionDate === today;
  const blockedBy = rewardedToday ? 'rewarded_today' : tickets >= GUARD_TICKET_MAX ? 'ticket_full' : null;

  return { rewardedToday, tickets, available: blockedBy == null, blockedBy };
}

/** 영역에서 앱을 눌렀을 때 호출한다. 줄 수 없으면 progress를 그대로 돌려준다. */
export function grantVisitMissionTicket<T extends VisitMissionProgress>(progress: T, today: string) {
  const status = getVisitMissionStatus(progress, today);
  if (!status.available) {
    return { progress, granted: false, blockedBy: status.blockedBy };
  }

  return {
    progress: { ...progress, visitMissionDate: today, guardTickets: status.tickets + 1 },
    granted: true,
    blockedBy: null,
  };
}

/** 보초 동전쥐 1개를 써서 지금부터 1시간 동안 방해 이벤트를 막는다. 보초 동전쥐이 없으면 바꾸지 않는다. */
export function spendGuardTicket<T extends VisitMissionProgress & { obstacleSafeUntil: string | null }>(
  progress: T,
  now: number,
) {
  const tickets = getGuardTickets(progress);
  if (tickets <= 0) {
    return { progress, used: false };
  }

  return {
    progress: {
      ...progress,
      guardTickets: tickets - 1,
      obstacleSafeUntil: new Date(now + GUARD_TICKET_SAFE_HOURS * 60 * 60 * 1000).toISOString(),
    },
    used: true,
  };
}
