// 페이지 전환 및 클라이언트 데이터 로딩 상태를 통합 관리하는 경량 스토어 (SSR 안전)

type LoadingListener = () => void;

export interface LoadingSnapshot {
  active: boolean;
  navigating: boolean;
  dataCount: number;
}

const listeners = new Set<LoadingListener>();

let dataCount = 0;
let navCount = 0;
let navSafetyTimer: ReturnType<typeof setTimeout> | undefined;

let snapshot: LoadingSnapshot = {
  active: false,
  navigating: false,
  dataCount: 0,
};

function emit() {
  snapshot = {
    active: dataCount > 0 || navCount > 0,
    navigating: navCount > 0,
    dataCount,
  };
  listeners.forEach((listener) => listener());
}

export function subscribeLoading(listener: LoadingListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getLoadingSnapshot(): LoadingSnapshot {
  return snapshot;
}

/** 클라이언트 데이터 요청 시작을 알리고, 종료 시 호출할 해제 함수를 반환한다. */
export function startDataLoad(): () => void {
  if (typeof window === "undefined") return () => {};
  let finished = false;
  dataCount += 1;
  emit();
  return () => {
    if (finished) return;
    finished = true;
    dataCount = Math.max(0, dataCount - 1);
    emit();
  };
}

/** Promise 생명주기에 맞춰 데이터 로딩 상태를 자동 추적한다. */
export async function trackDataLoad<T>(work: Promise<T> | (() => Promise<T>)): Promise<T> {
  if (typeof window === "undefined") {
    return typeof work === "function" ? work() : work;
  }
  const done = startDataLoad();
  try {
    return await (typeof work === "function" ? work() : work);
  } finally {
    done();
  }
}

/** 페이지 전환 시작을 알린다. 안전 타임아웃(12초)으로 취소된 전환이 고착되지 않도록 방지한다. */
export function startNavigation(): void {
  if (typeof window === "undefined") return;
  navCount += 1;
  if (navSafetyTimer !== undefined) clearTimeout(navSafetyTimer);
  navSafetyTimer = setTimeout(() => {
    navCount = 0;
    navSafetyTimer = undefined;
    emit();
  }, 12_000);
  emit();
}

/** 현재 진행 중인 페이지 전환을 종료한다. */
export function finishNavigation(): void {
  if (typeof window === "undefined") return;
  if (navSafetyTimer !== undefined) {
    clearTimeout(navSafetyTimer);
    navSafetyTimer = undefined;
  }
  if (navCount === 0) return;
  navCount = 0;
  emit();
}
