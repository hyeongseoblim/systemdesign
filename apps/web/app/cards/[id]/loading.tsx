import { RouteLoadingSignal } from "@/components/GlobalLoadingBar";

export default function CardDetailLoading() {
  return (
    <div className="route-loading route-loading-detail" role="status" aria-live="polite" aria-label="학습 카드를 불러오고 있어요">
      <RouteLoadingSignal />
      <div className="route-loading-head">
        <span className="route-loading-label">학습 카드를 불러오고 있어요</span>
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
        <div className="skeleton-card skeleton-body">
          <div className="skeleton-line medium" />
          <div className="skeleton-line" />
          <div className="skeleton-line" />
          <div className="skeleton-line short" />
        </div>
      </div>
    </div>
  );
}
