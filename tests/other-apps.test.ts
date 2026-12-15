import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import {
  getMiniAppDeepLink,
  getPromotableMiniApps,
  isBundledIconPath,
  OTHER_MINI_APPS,
  SELF_APP_NAME,
} from '../src/other-apps.ts';

assert.equal(SELF_APP_NAME, 'money-jar');

// 소개할 앱은 이 순서로 5개(주 사용자 50~60대 기준), 모두 화면에 보여줄 수 있어야 한다.
assert.deepEqual(
  OTHER_MINI_APPS.map((app) => app.appName),
  ['lucky-point', 'urimal-hansang', 'teto', 'money-top', 'woori-dul'],
);
assert.deepEqual(getPromotableMiniApps(OTHER_MINI_APPS), OTHER_MINI_APPS);
assert.deepEqual(
  OTHER_MINI_APPS.map((app) => getMiniAppDeepLink(app.appName)),
  ['intoss://lucky-point', 'intoss://urimal-hansang', 'intoss://teto', 'intoss://money-top', 'intoss://woori-dul'],
);

// 아이콘은 외부 요청 없이 번들(public/) 안 파일이어야 한다.
for (const app of OTHER_MINI_APPS) {
  assert.ok(app.description.trim().length > 0, `${app.appName} 한 줄 소개`);
  assert.ok(isBundledIconPath(app.icon), `${app.appName} 아이콘 경로`);
  assert.ok(existsSync(new URL(`../public/${app.icon}`, import.meta.url)), `${app.icon} 파일`);
}
assert.equal(isBundledIconPath('https://static.toss.im/appsintoss/30535/a.png'), false);
assert.equal(isBundledIconPath('/other-apps/a.png'), false);
assert.equal(isBundledIconPath('other-apps/../a.png'), false);

const icon = 'other-apps/lucky-diary.png';
const apps = getPromotableMiniApps([
  { appName: 'lucky-diary', title: '복 일기', description: '하루 한 줄 기록', icon },
  { appName: 'money-jar', title: '돈항아리', description: '자기 자신은 소개하지 않는다', icon },
  { appName: 'lucky-diary', title: '중복', description: '같은 앱은 한 번만', icon },
  { appName: 'Bad Name!', title: '잘못된 이름', description: '스킴에 못 쓰는 이름', icon },
  { appName: 'no-title', title: '  ', description: '제목 없는 앱', icon },
  { appName: '', title: '빈 이름', description: '', icon },
  { appName: 'remote-icon', title: '외부 아이콘', description: '', icon: 'https://example.com/a.png' },
]);
assert.deepEqual(apps, [{ appName: 'lucky-diary', title: '복 일기', description: '하루 한 줄 기록', icon }]);
assert.deepEqual(getPromotableMiniApps([]), []);

// 다른 미니앱은 intoss://<앱 이름> 스킴으로 연다.
assert.equal(getMiniAppDeepLink('lucky-diary'), 'intoss://lucky-diary');
assert.equal(getMiniAppDeepLink(' money-jar '), 'intoss://money-jar');

console.log('other apps tests passed');
