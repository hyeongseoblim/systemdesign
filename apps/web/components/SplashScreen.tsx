"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const SPLASH_KEY = "jobStudy::splashSeen";
const MIN_DISPLAY_MS = 1350;
const MAX_WAIT_MS = 2400;
const FADE_OUT_MS = 380;

type SplashPhase = "visible" | "exiting" | "hidden";

function PawPrintIcon() {
  return (
    <svg
      className="app-splash-paw-icon"
      viewBox="0 0 24 24"
      width="13"
      height="13"
      fill="currentColor"
      aria-hidden="true"
    >
      <circle cx="7" cy="8.5" r="2.1" />
      <circle cx="12" cy="6.2" r="2.1" />
      <circle cx="17" cy="8.5" r="2.1" />
      <path d="M12 11c-3.1 0-5.4 2.3-5.4 4.9 0 1.6 1.2 2.6 2.8 2.6 1 0 1.8-.3 2.6-.3s1.6.3 2.6.3c1.6 0 2.8-1 2.8-2.6 0-2.6-2.3-4.9-5.4-4.9z" />
    </svg>
  );
}

export default function SplashScreen() {
  const [phase, setPhase] = useState<SplashPhase>("visible");
  const dismissedRef = useRef(false);
  const removeTimerRef = useRef<number | undefined>(undefined);
  const fadeDurationRef = useRef(FADE_OUT_MS);

  const dismiss = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    try {
      sessionStorage.setItem(SPLASH_KEY, "1");
    } catch {
      // Ignore storage errors (private mode / quota exceeded).
    }
    const fadeDuration = fadeDurationRef.current;
    if (fadeDuration === 0) {
      setPhase("hidden");
      return;
    }
    setPhase("exiting");
    removeTimerRef.current = window.setTimeout(() => {
      setPhase("hidden");
    }, fadeDuration);
  }, []);

  useEffect(() => {
    if (document.documentElement.dataset.splash === "skip") {
      dismissedRef.current = true;
      setPhase("hidden");
      return;
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const minDuration = reducedMotion ? 600 : MIN_DISPLAY_MS;
    fadeDurationRef.current = reducedMotion ? 0 : FADE_OUT_MS;

    let loadHandler: (() => void) | undefined;

    const minTimer = window.setTimeout(() => {
      if (document.readyState === "complete") {
        dismiss();
      } else {
        loadHandler = () => dismiss();
        window.addEventListener("load", loadHandler, { once: true });
      }
    }, minDuration);

    const maxTimer = window.setTimeout(() => {
      dismiss();
    }, MAX_WAIT_MS);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        dismiss();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
      if (removeTimerRef.current !== undefined) {
        window.clearTimeout(removeTimerRef.current);
      }
      if (loadHandler) {
        window.removeEventListener("load", loadHandler);
      }
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [dismiss]);

  if (phase === "hidden") return null;

  return (
    <div
      className={`app-splash${phase === "exiting" ? " is-exiting" : ""}`}
      role="status"
      aria-live="polite"
      aria-label="STUDY WITH JOB 앱 로딩 중"
      onClick={dismiss}
    >
      <div className="app-splash-inner">
        <div className="app-splash-stage" aria-hidden="true">
          <div className="app-splash-glow" />
          <div className="app-splash-ring" />
          <span className="app-splash-float app-splash-float-a">✦</span>
          <span className="app-splash-float app-splash-float-b">✦</span>
          <img
            className="app-splash-mascot"
            src="/splash-mascot.webp?v=2"
            alt=""
            width={633}
            height={640}
            decoding="sync"
            fetchPriority="high"
          />
          <div className="app-splash-shadow" />
        </div>

        <div className="app-splash-brand">
          <span className="app-splash-pill">STUDY BUDDY</span>
          <p className="app-splash-title">STUDY WITH JOB</p>
          <p className="app-splash-subtitle">오늘의 학습 카드를 펼치고 있어요</p>
        </div>

        <div className="app-splash-loader" aria-hidden="true">
          <div className="app-splash-bar">
            <div className="app-splash-bar-fill" />
          </div>
          <div className="app-splash-paws">
            <PawPrintIcon />
            <PawPrintIcon />
            <PawPrintIcon />
          </div>
        </div>
      </div>
    </div>
  );
}
