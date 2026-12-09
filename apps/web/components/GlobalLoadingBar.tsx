"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  finishNavigation,
  getLoadingSnapshot,
  startDataLoad,
  startNavigation,
  subscribeLoading,
  type LoadingSnapshot,
} from "@/lib/loading";

const SERVER_SNAPSHOT: LoadingSnapshot = {
  active: false,
  navigating: false,
  dataCount: 0,
};

function getServerSnapshot(): LoadingSnapshot {
  return SERVER_SNAPSHOT;
}

function isInternalNavigationLink(anchor: HTMLAnchorElement): boolean {
  const href = anchor.getAttribute("href");
  if (!href || href.startsWith("#")) return false;
  if (anchor.hasAttribute("download")) return false;
  const target = anchor.getAttribute("target");
  if (target && target !== "_self") return false;

  try {
    const nextUrl = new URL(anchor.href, window.location.href);
    if (nextUrl.origin !== window.location.origin) return false;
    if (nextUrl.protocol !== "http:" && nextUrl.protocol !== "https:") return false;
    // 같은 경로+쿼리에서 해시만 바꾸는 이동은 라우트 전환이 아니다.
    return (
      nextUrl.pathname !== window.location.pathname
      || nextUrl.search !== window.location.search
    );
  } catch {
    return false;
  }
}

/** Next.js loading.tsx가 마운트돼 있는 동안 전역 상단 로딩바를 활성 상태로 유지한다. */
export function RouteLoadingSignal() {
  useEffect(() => {
    const done = startDataLoad();
    return () => done();
  }, []);
  return null;
}

export default function GlobalLoadingBar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchString = searchParams.toString();
  const { active } = useSyncExternalStore(
    subscribeLoading,
    getLoadingSnapshot,
    getServerSnapshot
  );

  const [visible, setVisible] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [progress, setProgress] = useState(0);
  const wasActiveRef = useRef(false);

  // 경로 또는 쿼리가 바뀌면 페이지 전환 완료로 간주한다.
  useEffect(() => {
    finishNavigation();
  }, [pathname, searchString]);

  // 내부 링크 클릭, GET 폼 제출, 브라우저 뒤로/앞으로 이동 시 페이지 전환 로딩을 시작한다.
  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (
        event.defaultPrevented
        || event.button !== 0
        || event.metaKey
        || event.ctrlKey
        || event.shiftKey
        || event.altKey
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (!isInternalNavigationLink(anchor)) return;
      startNavigation();
    }

    function onSubmit(event: SubmitEvent) {
      if (event.defaultPrevented) return;
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      const method = (form.getAttribute("method") ?? "get").toLowerCase();
      if (method !== "get") return;
      const formTarget = form.getAttribute("target");
      if (formTarget && formTarget !== "_self") return;
      try {
        const actionUrl = new URL(form.action || window.location.href, window.location.href);
        if (actionUrl.origin === window.location.origin) {
          startNavigation();
        }
      } catch {
        // Ignore invalid action URLs.
      }
    }

    function onPopState() {
      startNavigation();
    }

    document.addEventListener("click", onClick);
    document.addEventListener("submit", onSubmit);
    window.addEventListener("popstate", onPopState);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("submit", onSubmit);
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  // 로딩 상태에 맞춰 0 → 88% 점진 진행 후 완료 시 100%로 마무리하고 페이드아웃한다.
  useEffect(() => {
    if (active) {
      wasActiveRef.current = true;
      setCompleting(false);
      setVisible(true);
      setProgress((prev) => (prev > 14 && prev < 95 ? prev : 16));

      const trickle = window.setInterval(() => {
        setProgress((prev) => {
          if (prev >= 88) return prev;
          const step = Math.max(1.2, (88 - prev) * 0.18);
          return Math.min(88, Number((prev + step).toFixed(1)));
        });
      }, 220);

      return () => {
        window.clearInterval(trickle);
      };
    }

    if (!wasActiveRef.current) return;
    wasActiveRef.current = false;
    setProgress(100);
    setCompleting(true);

    const fadeTimer = window.setTimeout(() => {
      setVisible(false);
    }, 240);

    const resetTimer = window.setTimeout(() => {
      setCompleting(false);
      setProgress(0);
    }, 480);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(resetTimer);
    };
  }, [active]);

  const isShown = visible || active;

  return (
    <div
      className={`global-loading-bar${isShown ? " is-visible" : ""}${completing ? " is-completing" : ""}`}
      role={isShown ? "progressbar" : undefined}
      aria-label={isShown ? "페이지 및 데이터 불러오는 중" : undefined}
      aria-valuemin={isShown ? 0 : undefined}
      aria-valuemax={isShown ? 100 : undefined}
      aria-valuenow={isShown ? Math.round(progress) : undefined}
      aria-hidden={!isShown}
    >
      <span
        className="global-loading-bar-fill"
        style={{ transform: `scaleX(${Math.max(0, Math.min(1, progress / 100))})` }}
      />
    </div>
  );
}
