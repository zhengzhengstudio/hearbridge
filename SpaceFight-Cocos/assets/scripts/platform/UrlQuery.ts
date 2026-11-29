/**
 * 安全的 URL query 参数读取。
 *
 * Cocos 原生（Android / HarmonyOS JSB）里 `window` 被模拟出来，但 `URLSearchParams`
 * 并不存在——直接 `new URLSearchParams(window.location.search)` 会抛
 * `ReferenceError: URLSearchParams is not defined`，让整个战斗初始化中断
 * （0.13.41 真机诊断日志里就有这条致命记录）。
 *
 * 这里统一用 typeof 守卫 + try/catch 包住，任何平台拿不到参数时都返回 null / false，
 * 只影响调试开关，绝不影响玩法。
 */

interface LocationLike {
  search?: string;
}

interface WindowLike {
  location?: LocationLike;
}

function globalWindow(): WindowLike | null {
  try {
    const scope = globalThis as unknown as { window?: WindowLike };
    return scope.window ?? null;
  } catch {
    return null;
  }
}

function searchString(): string {
  const win = globalWindow();
  const search = win?.location?.search;
  return typeof search === 'string' ? search : '';
}

type ParamsCtor = new (search: string) => { get(name: string): string | null };

/** 读取单个 query 参数；原生 / 无 URLSearchParams / 任何异常一律返回 null。 */
export function readQueryParam(name: string): string | null {
  try {
    const Ctor = (globalThis as unknown as { URLSearchParams?: ParamsCtor }).URLSearchParams;
    if (typeof Ctor !== 'function') return null;
    return new Ctor(searchString()).get(name);
  } catch {
    return null;
  }
}

/** 是否存在某个 query 开关（用于 ?__sfwalk 之类的调试钩子）。 */
export function hasQueryParam(name: string): boolean {
  return readQueryParam(name) !== null;
}
