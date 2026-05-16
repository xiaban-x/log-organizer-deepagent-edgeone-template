"use client";

import { useState, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function LogInput() {
  const { t } = useI18n();
  const [logs, setLogs] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const EXAMPLE_LOGS = `192.168.1.100 - - [15/May/2026:09:23:11 +0800] "GET /api/users HTTP/1.1" 200 4523
192.168.1.101 - - [15/May/2026:09:23:12 +0800] "POST /api/auth/login HTTP/1.1" 401 89
192.168.1.102 - - [15/May/2026:09:23:15 +0800] "GET /api/products HTTP/1.1" 500 234
{"level":"error","msg":"Connection pool exhausted: max connections (100) reached","service":"user-service","timestamp":"2026-05-15T09:23:16.234Z"}
{"level":"warn","msg":"Slow query detected: SELECT * FROM orders took 3.2s","service":"order-service","timestamp":"2026-05-15T09:23:17.891Z"}
{"level":"info","msg":"Cache hit ratio: 87.3%","service":"cache-service","timestamp":"2026-05-15T09:23:18.001Z"}
{"level":"error","msg":"DNS resolution timeout for payments.internal.svc","service":"payment-service","timestamp":"2026-05-15T09:23:19.456Z"}
[FATAL] 2026-05-15 09:23:20 - OOM killer invoked: process user-service (pid 3847) using 2.1GB
[ERROR] 2026-05-15 09:23:21 - Authentication token expired for user_id=58392, session invalidated
[WARN] 2026-05-15 09:23:22 - Rate limit approaching: 847/1000 requests in current window
[ERROR] 2026-05-15 09:23:23 - Database replication lag: 12.4s (threshold: 5s)
[INFO] 2026-05-15 09:23:24 - Deployment v2.4.1 rolling update: 3/5 pods ready
[ERROR] 2026-05-15 09:23:25 - Socket connection reset by peer: 10.0.3.42:5432
[WARN] 2026-05-15 09:23:26 - Certificate expiry warning: api.example.com expires in 7 days
192.168.1.103 - - [15/May/2026:09:23:27 +0800] "GET /health HTTP/1.1" 200 15
192.168.1.104 - - [15/May/2026:09:23:28 +0800] "POST /api/orders HTTP/1.1" 503 67
{"level":"error","msg":"Redis cluster node unreachable: 10.0.2.15:6379","service":"session-service","timestamp":"2026-05-15T09:23:29.789Z"}
{"level":"warn","msg":"Memory usage at 89%: consider scaling horizontally","service":"monitoring","timestamp":"2026-05-15T09:23:30.123Z"}
[CRITICAL] 2026-05-15 09:23:31 - Data integrity check failed: checksum mismatch on block 0x4F2A`;


  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith("text/")) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setLogs(event.target?.result as string);
      };
      reader.readAsText(file);
    }
  }, []);

  const handleAnalyze = useCallback(() => {
    if (!logs.trim()) return;
    setIsAnalyzing(true);
    // Dispatch custom event for analysis-panel to pick up
    window.dispatchEvent(
      new CustomEvent("start-analysis", { detail: { logs: logs.trim() } })
    );
  }, [logs]);

  const handleClear = useCallback(() => {
    setLogs("");
    setIsAnalyzing(false);
    window.dispatchEvent(new CustomEvent("clear-analysis"));
  }, []);

  // Listen for analysis completion
  const handleAnalysisComplete = useCallback(() => {
    setIsAnalyzing(false);
  }, []);

  // Register listener
  if (typeof window !== "undefined") {
    window.removeEventListener("analysis-complete", handleAnalysisComplete);
    window.addEventListener("analysis-complete", handleAnalysisComplete);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{t.logInput}</CardTitle>
      </CardHeader>
      <CardContent>
        <div
          className={cn("relative", isDragging && "ring-2 ring-primary ring-offset-2 rounded-md")}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <Textarea
            ref={textareaRef}
            id="log-input"
            label={t.pasteOrDrop}
            placeholder={t.placeholder}
            value={logs}
            onChange={(e) => setLogs(e.target.value)}
            className="min-h-[300px] font-mono text-xs"
            disabled={isAnalyzing}
          />
          {isDragging && (
            <div className="absolute inset-0 flex items-center justify-center rounded-md bg-primary/10 border-2 border-dashed border-primary">
              <p className="text-sm font-medium text-primary">{t.dropFileHere}</p>
            </div>
          )}
        </div>
        <div className="mt-4 flex gap-2">
          <Button
            onClick={handleAnalyze}
            disabled={!logs.trim() || isAnalyzing}
          >
            {isAnalyzing ? t.analyzing : t.analyze}
          </Button>
          <Button variant="ghost" onClick={handleClear} disabled={isAnalyzing}>
            {t.clear}
          </Button>
          {!logs.trim() && (
            <Button variant="ghost" onClick={() => setLogs(EXAMPLE_LOGS)} className="ml-auto text-xs">
              {t.tryExample}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
