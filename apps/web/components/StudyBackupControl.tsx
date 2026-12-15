"use client";

import { useRef, useState, type ChangeEvent } from "react";
import "@/styles/quickbite.css";
import { Button } from "@astryxdesign/core/Button";
import { exportStudyBackup, importStudyBackup } from "@/lib/backup";

interface BackupStatus {
  tone: "idle" | "success" | "error";
  message: string;
}

function formatBackupFilename(date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `jobstudy-backup-${yyyy}-${mm}-${dd}.json`;
}

export default function StudyBackupControl() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<BackupStatus>({ tone: "idle", message: "" });

  function handleExport() {
    try {
      const json = exportStudyBackup();
      const filename = formatBackupFilename();
      const blob = new Blob([json], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus({
        tone: "success",
        message: `백업 파일(${filename})을 내려받았어요.`,
      });
    } catch {
      setStatus({
        tone: "error",
        message: "백업 파일을 생성하지 못했어요. 잠시 후 다시 시도해 주세요.",
      });
    }
  }

  function handleTriggerImport() {
    fileInputRef.current?.click();
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const raw = await file.text();
      const result = importStudyBackup(raw);
      if (result.ok) {
        setStatus({
          tone: "success",
          message:
            result.restoredCount > 0
              ? `학습 기록 ${result.restoredCount}개 항목을 복원했어요.`
              : "유효한 백업 파일이지만 복원할 학습 기록이 없어요.",
        });
      } else {
        setStatus({
          tone: "error",
          message: result.error ?? "백업 파일을 불러오지 못했어요.",
        });
      }
    } catch {
      setStatus({
        tone: "error",
        message: "선택한 파일을 읽지 못했어요. JSON 백업 파일인지 확인해 주세요.",
      });
    }
  }

  return (
    <div className="backup-control">
      <div className="backup-control-actions">
        <Button
          type="button"
          className="app-control"
          variant="secondary"
          size="sm"
          label="학습 기록 백업(.json)"
          onClick={handleExport}
        />
        <Button
          type="button"
          className="app-control"
          variant="secondary"
          size="sm"
          label="백업 불러오기"
          onClick={handleTriggerImport}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          aria-label="백업 JSON 파일 선택"
          onChange={handleFileChange}
        />
      </div>
      <p
        className={`backup-status${status.tone !== "idle" ? ` is-${status.tone}` : ""}`}
        role="status"
        aria-live="polite"
      >
        {status.message}
      </p>
    </div>
  );
}
