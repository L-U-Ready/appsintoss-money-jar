import assert from 'node:assert/strict';
import { getMiniAppDeepLink, getPromotableMiniApps, OTHER_MINI_APPS, SELF_APP_NAME } from '../src/other-apps.ts';

// 지금은 출시된 다른 앱이 없으므로 기본 목록은 비어 있고, 그러면 영역이 숨는다.
assert.deepEqual(OTHER_MINI_APPS, []);
assert.deepEqual(getPromotableMiniApps(OTHER_MINI_APPS), []);
assert.equal(SELF_APP_NAME, 'money-jar');

const apps = getPromotableMiniApps([
  { appName: 'lucky-diary', title: '복 일기', description: '하루 한 줄 기록' },
  { appName: 'money-jar', title: '돈항아리', description: '자기 자신은 소개하지 않는다' },
  { appName: 'lucky-diary', title: '중복', description: '같은 앱은 한 번만' },
  { appName: 'Bad Name!', title: '잘못된 이름', description: '스킴에 못 쓰는 이름' },
  { appName: 'no-title', title: '  ', description: '제목 없는 앱' },
  { appName: '', title: '빈 이름', description: '' },
]);
assert.deepEqual(apps, [{ appName: 'lucky-diary', title: '복 일기', description: '하루 한 줄 기록' }]);

// 다른 미니앱은 intoss://<앱 이름> 스킴으로 연다.
assert.equal(getMiniAppDeepLink('lucky-diary'), 'intoss://lucky-diary');
assert.equal(getMiniAppDeepLink(' money-jar '), 'intoss://money-jar');

console.log('other apps tests passed');
