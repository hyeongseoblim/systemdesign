export const STUDY_BACKUP_VERSION = 1;

export interface StudyBackupPayload {
  version: 1;
  exportedAt: string;
  entries: Record<string, string>;
}

const STUDY_KEY_PREFIX = "jobStudy::";
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function collectStudyEntries(): Record<string, string> {
  const entries: Record<string, string> = {};
  if (typeof localStorage === "undefined") return entries;
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(STUDY_KEY_PREFIX) && !FORBIDDEN_KEYS.has(key)) {
        keys.push(key);
      }
    }
    keys.sort();
    for (const key of keys) {
      const value = localStorage.getItem(key);
      if (typeof value === "string") {
        entries[key] = value;
      }
    }
  } catch {
    return {};
  }
  return entries;
}

export function exportStudyBackup(now = new Date().toISOString()): string {
  const payload: StudyBackupPayload = {
    version: STUDY_BACKUP_VERSION,
    exportedAt: now,
    entries: collectStudyEntries(),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseStudyBackup(
  raw: string,
): { ok: true; payload: StudyBackupPayload } | { ok: false; error: string } {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return { ok: false, error: "백업 파일 내용이 비어 있어요." };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "올바른 JSON 형식의 백업 파일이 아니에요." };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: "백업 파일 구조가 올바르지 않아요." };
  }

  if (parsed.version !== STUDY_BACKUP_VERSION) {
    return {
      ok: false,
      error: `지원하지 않는 백업 버전이에요. (지원 버전: ${STUDY_BACKUP_VERSION})`,
    };
  }

  if (typeof parsed.exportedAt !== "string") {
    return { ok: false, error: "백업 생성 시각(exportedAt) 정보가 올바르지 않아요." };
  }

  if (!isPlainObject(parsed.entries)) {
    return { ok: false, error: "백업 데이터(entries) 형식이 올바르지 않아요." };
  }

  const rawEntries = parsed.entries;
  const cleanEntries: Record<string, string> = {};

  for (const key of Object.keys(rawEntries)) {
    if (FORBIDDEN_KEYS.has(key) || !key.startsWith(STUDY_KEY_PREFIX)) {
      return {
        ok: false,
        error: `허용되지 않는 학습 기록 키가 포함되어 있어요: ${key}`,
      };
    }
    const value = rawEntries[key];
    if (typeof value !== "string") {
      return {
        ok: false,
        error: `학습 기록 값이 문자열 형식이 아니에요: ${key}`,
      };
    }
    cleanEntries[key] = value;
  }

  return {
    ok: true,
    payload: {
      version: STUDY_BACKUP_VERSION,
      exportedAt: parsed.exportedAt,
      entries: cleanEntries,
    },
  };
}

export function importStudyBackup(
  raw: string,
): { ok: boolean; restoredCount: number; error?: string } {
  const parsed = parseStudyBackup(raw);
  if ("error" in parsed) {
    return { ok: false, restoredCount: 0, error: parsed.error };
  }

  if (typeof localStorage === "undefined") {
    return {
      ok: false,
      restoredCount: 0,
      error: "이 환경에서는 브라우저 저장소(localStorage)를 사용할 수 없어요.",
    };
  }

  const pairs = Object.entries(parsed.payload.entries);
  let restoredCount = 0;

  try {
    for (const [key, value] of pairs) {
      localStorage.setItem(key, value);
      restoredCount += 1;
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("study-change"));
    }
    return { ok: true, restoredCount };
  } catch {
    return {
      ok: false,
      restoredCount,
      error: "브라우저 저장소에 학습 기록을 복원하지 못했어요. 저장 공간이나 브라우저 설정을 확인해 주세요.",
    };
  }
}
