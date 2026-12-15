// 방문 미션: '함께 보면 좋은 미니앱' 영역에서 다른 앱을 둘러보고 돌아오면, 하루 1번 그 자리에서
// 보초 동전쥐가 1시간 동안 방해 이벤트(고양이·도둑쥐)를 막아 준다.
//
// 운영정책 2-2(2026-11-30 완화 공지): 자사 미니앱 이동은 명시적 홍보 영역이나 '방문 미션'처럼
// 사용자가 스스로 고르는 경우만 허용된다. 그래서 이동은 사용자가 영역에서 직접 누를 때만 일어난다.
//
// 흐름
// 1. 영역에서 앱을 누르면 '나갔다 오는 중' 표시(visitMissionPendingAt)를 저장하고 이동한다.
// 2. 화면이 다시 보이면(visibilitychange/focus, 또는 웹뷰가 새로 열려 상태를 다시 불러올 때)
//    오늘 아직 안 받았으면 바로 1시간 보호를 켠다. 같은 날(서울 자정 기준)에는 한 번만.
// 3. 이미 보호 중이면 남은 시간에 더하지 않고, 지금부터 1시간과 기존 끝 시각 중 늦은 쪽을 쓴다.
//
// 실제로 다른 앱을 봤는지는 알 수 없다. 토스 포인트나 복돈은 주지 않는다.

export const VISIT_MISSION_SAFE_HOURS = 1;

export type VisitMissionProgress = {
  /** 마지막으로 방문 미션 보호를 켠 날(YYYY-MM-DD, 서울). */
  visitMissionDate: string | null;
  /** 영역에서 다른 앱을 눌러 나간 시각. 돌아와서 보호를 켜면 비운다. */
  visitMissionPendingAt: string | null;
  obstacleSafeUntil: string | null;
};

export type VisitMissionStatus = {
  /** 오늘 이미 보초 동전쥐를 불렀는지. */
  doneToday: boolean;
  /** 다른 앱으로 나갔다가 아직 돌아오지 않은 상태인지. */
  pending: boolean;
};

export function getVisitMissionStatus(progress: VisitMissionProgress, today: string): VisitMissionStatus {
  return {
    doneToday: progress.visitMissionDate === today,
    pending: progress.visitMissionPendingAt != null,
  };
}

/** 영역에서 앱을 눌렀을 때. 오늘 이미 받았으면 아무것도 바꾸지 않는다. */
export function startVisitMission<T extends VisitMissionProgress>(progress: T, today: string, now: number) {
  if (progress.visitMissionDate === today) {
    return { progress, started: false };
  }

  return { progress: { ...progress, visitMissionPendingAt: new Date(now).toISOString() }, started: true };
}

/** 이동하지 못했을 때 '나갔다 오는 중' 표시를 지운다. */
export function cancelVisitMission<T extends VisitMissionProgress>(progress: T) {
  if (progress.visitMissionPendingAt == null) {
    return progress;
  }

  return { ...progress, visitMissionPendingAt: null };
}

/**
 * 돌아왔을 때. 나갔다 온 표시가 있고 오늘 아직 안 받았으면 1시간 보호를 켠다.
 * 이미 보호 중이면 더하지 않고 늦게 끝나는 쪽을 유지한다.
 */
export function completeVisitMission<T extends VisitMissionProgress>(progress: T, today: string, now: number) {
  if (progress.visitMissionPendingAt == null) {
    return { progress, completed: false };
  }

  if (progress.visitMissionDate === today) {
    return { progress: { ...progress, visitMissionPendingAt: null }, completed: false };
  }

  const missionSafeUntil = now + VISIT_MISSION_SAFE_HOURS * 60 * 60 * 1000;
  const currentSafeUntil = progress.obstacleSafeUntil == null ? 0 : Date.parse(progress.obstacleSafeUntil) || 0;

  return {
    progress: {
      ...progress,
      visitMissionDate: today,
      visitMissionPendingAt: null,
      obstacleSafeUntil: new Date(Math.max(missionSafeUntil, currentSafeUntil)).toISOString(),
    },
    completed: true,
  };
}

/** 보호 남은 시간을 'mm:ss'(1시간 이상이면 'h:mm:ss')로. */
export function formatProtectionRemaining(safeUntil: string | null, now: number) {
  const remainingMs = safeUntil == null ? 0 : Math.max(Date.parse(safeUntil) - now, 0);
  const totalSeconds = Math.ceil(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mmss = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return hours > 0 ? `${hours}:${mmss}` : mmss;
}
