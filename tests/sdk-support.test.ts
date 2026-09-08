import assert from 'node:assert/strict';
import { isSdkFunctionSupported } from '../src/sdk-support.ts';

// 브릿지가 없으면 SDK의 isSupported()가 false를 주지 않고 예외를 던진다.
const throwing = Object.assign(() => {}, {
  isSupported() {
    throw new Error('loadFullScreenAd_isSupported is not a constant handler');
  },
});
assert.equal(isSdkFunctionSupported(throwing), false);

// 명시적으로 지원하지 않는다고 하면 그대로 따른다.
assert.equal(isSdkFunctionSupported(Object.assign(() => {}, { isSupported: () => false })), false);

// 지원한다고 하면 지원하는 것이다.
assert.equal(isSdkFunctionSupported(Object.assign(() => {}, { isSupported: () => true })), true);

// isSupported가 없으면 판단할 근거가 없으므로 지원한다고 본다(기존 동작 유지).
assert.equal(isSdkFunctionSupported(() => {}), true);
assert.equal(isSdkFunctionSupported(Object.assign(() => {}, { isSupported: undefined })), true);

// 함수 자체가 없으면 지원하지 않는다.
assert.equal(isSdkFunctionSupported(undefined), false);
assert.equal(isSdkFunctionSupported(null), false);
assert.equal(isSdkFunctionSupported({}), false);

console.log('sdk support tests passed');
