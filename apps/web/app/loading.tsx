import { RouteLoadingSignal } from "@/components/GlobalLoadingBar";

export default function AppLoading() {
  return (
    <div className="route-loading" role="status" aria-live="polite" aria-label="화면을 불러오고 있어요">
      <RouteLoadingSignal />
      <div className="route-loading-head">
        <span className="route-loading-label">학습 화면을 불러오고 있어요</span>
        <div className="inline-loading-bar" aria-hidden="true">
          <span />
        </div>
      </div>
      <div className="route-loading-skeleton" aria-hidden="true">
        <div className="skeleton-card skeleton-hero">
          <div className="skeleton-line short" />
          <div className="skeleton-line title" />
          <div className="skeleton-line medium" />
        </div>
        <div className="skeleton-grid">
          <div className="skeleton-card">
            <div className="skeleton-line short" />
            <div className="skeleton-line medium" />
            <div className="skeleton-line" />
          </div>
          <div className="skeleton-card">
            <div className="skeleton-line short" />
            <div className="skeleton-line medium" />
            <div className="skeleton-line" />
          </div>
        </div>
      </div>
    </div>
  );
}
