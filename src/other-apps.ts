// '이 제작자의 다른 미니앱' 영역에 소개할 앱 목록.
//
// 정책(미니앱 오픈 정책 2-2): 자사 미니앱 이동은 사용자가 이동한다는 걸 알고 스스로 누르는
// 명시적인 홍보 영역에서만 허용된다. 기능 버튼처럼 보이게 하거나 예상하지 못한 시점에
// 이동시키면 안 된다. 그래서 이 목록은 화면 아래쪽의 별도 영역에서만 쓰고, 비어 있으면
// 영역 자체를 숨긴다.
//
// 출시된 다른 앱이 생기면 아래 배열에 추가한다. appName은 콘솔에 등록한 앱 이름(영문,
// intoss://<appName> 스킴에 쓰이는 값)이다. 출시 전 앱은 intoss:// 로 열리지 않으니 넣지 않는다.
//
// 예:
// { appName: 'my-other-app', title: '다른 앱 이름', description: '한 줄 소개' },

export type OtherMiniApp = {
  appName: string;
  title: string;
  description: string;
};

export const SELF_APP_NAME = 'money-jar';

export const OTHER_MINI_APPS: OtherMiniApp[] = [];

const APP_NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/** 화면에 보여줄 수 있는 앱만 남긴다. 잘못된 이름, 빈 제목, 자기 자신, 중복은 뺀다. */
export function getPromotableMiniApps(apps: OtherMiniApp[], selfAppName = SELF_APP_NAME): OtherMiniApp[] {
  const seen = new Set<string>();

  return apps.filter((app) => {
    const appName = app.appName.trim();
    if (!APP_NAME_PATTERN.test(appName) || appName === selfAppName || seen.has(appName)) {
      return false;
    }

    if (app.title.trim().length === 0) {
      return false;
    }

    seen.add(appName);
    return true;
  });
}

export function getMiniAppDeepLink(appName: string) {
  return `intoss://${appName.trim()}`;
}
