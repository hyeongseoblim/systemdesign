import Link from "next/link";
import { TopicArea, AREA_LABELS } from "@/lib/api";
import InterviewStarter from "@/components/InterviewStarter";

const AREAS = Object.keys(AREA_LABELS) as TopicArea[];

export default async function InterviewHome({
  searchParams,
}: {
  searchParams: Promise<{ area?: string; topic?: string; difficulty?: string }>;
}) {
  const params = await searchParams;
  const initialArea = AREAS.includes(params.area as TopicArea)
    ? (params.area as TopicArea)
    : "SYSTEM_DESIGN";
  const parsedDifficulty = Number(params.difficulty);
  const initialDifficulty = Number.isInteger(parsedDifficulty) && parsedDifficulty >= 1 && parsedDifficulty <= 5
    ? parsedDifficulty
    : 4;

  return (
    <>
      <header className="topbar home-topbar">
        <div className="brand">
          <Link href="/" className="brand-home" aria-label="STUDY WITH JOB 홈">
            <span className="brand-mark" aria-hidden="true">S</span>
            <span className="brand-copy">
              <h1>면접 시뮬레이션</h1>
              <p>ChatGPT 웹으로 무료 연습</p>
            </span>
          </Link>
        </div>
      </header>

      <InterviewStarter
        initialArea={initialArea}
        initialTopic={params.topic ?? ""}
        initialDifficulty={initialDifficulty}
      />
    </>
  );
}
