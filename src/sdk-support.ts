/**
 * 앱인토스 SDK 함수가 현재 환경에서 쓸 수 있는지 판단한다.
 *
 * 브릿지가 없는 환경(일반 브라우저, 최소 지원 버전보다 낮은 토스앱)에서는
 * `isSupported()`가 false를 돌려주지 않고 `... is not a constant handler`로
 * 던진다. 그대로 두면 mock으로 빠지려던 가드가 오히려 예외를 내보낸다.
 */
export function isSdkFunctionSupported(fn: unknown): boolean {
  if (typeof fn !== 'function') {
    return false;
  }

  const isSupported = (fn as { isSupported?: () => boolean }).isSupported;

  if (typeof isSupported !== 'function') {
    return true;
  }

  try {
    return isSupported() !== false;
  } catch {
    return false;
  }
}
