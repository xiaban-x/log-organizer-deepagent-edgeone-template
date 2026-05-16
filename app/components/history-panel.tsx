"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";

interface HistoryItem {
  id: string;
  logPreview: string;
  createdAt: string;
}

export function HistoryPanel() {
  const { t } = useI18n();
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "list" }),
      });
      if (res.ok) {
        const { analyses } = await res.json();
        setHistory(analyses || []);
      } else {
        const data = await res.json().catch(() => ({}));
        if (res.status !== 503) setError(data.error || "Failed to load");
      }
    } catch {} finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
    // Refresh after each analysis completes
    window.addEventListener("analysis-complete", loadHistory);
    return () => window.removeEventListener("analysis-complete", loadHistory);
  }, [loadHistory]);

  const handleDelete = async (id: string) => {
    try {
      await fetch("/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id }),
      });
      setHistory((prev) => prev.filter((h) => h.id !== id));
    } catch {}
  };

  const handleLoad = async (id: string) => {
    try {
      const res = await fetch("/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "get", id }),
      });
      if (res.ok) {
        const { analysis } = await res.json();
        if (analysis?.report) {
          // Dispatch event to load report into analysis panel
          window.dispatchEvent(
            new CustomEvent("load-history-report", { detail: { report: analysis.report } })
          );
        }
      }
    } catch {}
  };

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
  };

  if (loading && history.length === 0) {
    return (
      <Card>
        <CardContent className="py-6 text-center text-sm text-muted-foreground">
          {t.historyLoading}
        </CardContent>
      </Card>
    );
  }

  if (history.length === 0 && !error) {
    return null; // Don't show card if no history
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">{t.history}</CardTitle>
          <Badge variant="secondary">{history.length}</Badge>
        </div>
      </CardHeader>
      <CardContent>
        {error && (
          <p className="text-xs text-muted-foreground mb-2">{error}</p>
        )}
        <div className="space-y-2 max-h-[300px] overflow-y-auto">
          {history.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-2 p-2 rounded-lg border bg-muted/30 hover:bg-muted/60 transition-colors"
            >
              <div className="flex-1 min-w-0">
                <p className="text-xs font-mono truncate text-foreground">
                  {item.logPreview || "Log analysis"}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  {formatDate(item.createdAt)}
                </p>
              </div>
              <div className="flex gap-1 shrink-0">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => handleLoad(item.id)}
                >
                  {t.loadReport}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                  onClick={() => handleDelete(item.id)}
                >
                  {t.deleteReport}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
