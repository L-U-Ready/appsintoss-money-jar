// '이 제작자의 다른 미니앱' 영역에 소개할 앱 목록.
//
// 정책(미니앱 오픈 정책 2-2): 자사 미니앱 이동은 사용자가 이동한다는 걸 알고 스스로 누르는
// 명시적인 홍보 영역에서만 허용된다. 기능 버튼처럼 보이게 하거나 예상하지 못한 시점에
// 이동시키면 안 된다. 그래서 이 목록은 화면 아래쪽의 별도 영역에서만 쓰고, 비어 있으면
// 영역 자체를 숨긴다.
//
// 앱인토스 채널톡 답변(2026-12-15): 제목·안내가 있는 별도 영역에서 사용자가 직접 눌렀을 때만
// 이동하는 방식이면 가능하다. 단 이렇게 넘어간 방문은 자연 유입으로 집계되지 않는다.
//
// appName은 콘솔에 등록한 앱 이름(영문, intoss://<appName> 스킴에 쓰이는 값)이다. 출시 전 앱은
// intoss:// 로 열리지 않으니 넣지 않는다. 아이콘은 외부 이미지 요청 없이 번들 안 파일을 쓴다:
// public/other-apps/<appName>.png (168x168, 화면에서는 52px로 보인다).
// 순서는 돈 항아리 주 사용자(50~60대)가 관심 가질 만한 순서다.

export type OtherMiniApp = {
  appName: string;
  title: string;
  description: string;
  /** public/ 기준 아이콘 경로. 번들에 들어 있는 파일이어야 한다. */
  icon: string;
};

export const SELF_APP_NAME = 'money-jar';

export const OTHER_MINI_APPS: OtherMiniApp[] = [
  {
    appName: 'lucky-point',
    title: '행운 포인트',
    description: '매일 아침 보는 오늘의 운세',
    icon: 'other-apps/lucky-point.png',
  },
  {
    appName: 'urimal-hansang',
    title: '우리말 한 상',
    description: '하루 5문제 속담과 우리말 퀴즈',
    icon: 'other-apps/urimal-hansang.png',
  },
  {
    appName: 'teto',
    title: '테이블픽',
    description: '오늘 뭐 먹지? 룰렛으로 메뉴 고르기',
    icon: 'other-apps/teto.png',
  },
  {
    appName: 'money-top',
    title: '동전쌓기',
    description: '은동전을 차곡차곡 쌓아 탑 올리기',
    icon: 'other-apps/money-top.png',
  },
  {
    appName: 'woori-dul',
    title: '우리 둘',
    description: '둘이 함께하는 커플 퀴즈와 기념일',
    icon: 'other-apps/woori-dul.png',
  },
];

const APP_NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/** 화면에 보여줄 수 있는 앱만 남긴다. 잘못된 이름, 빈 제목, 자기 자신, 중복은 뺀다. */
export function getPromotableMiniApps(apps: OtherMiniApp[], selfAppName = SELF_APP_NAME): OtherMiniApp[] {
  const seen = new Set<string>();

  return apps.filter((app) => {
    const appName = app.appName.trim();
    if (!APP_NAME_PATTERN.test(appName) || appName === selfAppName || seen.has(appName)) {
      return false;
    }

    if (app.title.trim().length === 0 || !isBundledIconPath(app.icon)) {
      return false;
    }

    seen.add(appName);
    return true;
  });
}

/** 아이콘은 번들 안 상대 경로만 허용한다(외부 URL·절대 경로 금지). */
export function isBundledIconPath(icon: string) {
  return /^other-apps\/[a-z0-9-]+\.png$/.test(icon);
}

export function getMiniAppDeepLink(appName: string) {
  return `intoss://${appName.trim()}`;
}
