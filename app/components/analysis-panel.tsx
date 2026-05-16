"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatCard } from "./stat-card";
import { ErrorList } from "./error-list";
import { TokenUsage } from "@/components/ui/token-usage";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface AnalysisReport {
  summary: { total: number; errors: number; warnings: number; info: number };
  severityDistribution: Record<string, number>;
  categoryBreakdown: Record<string, number>;
  topErrors: Array<{
    timestamp: string;
    message: string;
    category: string;
    severity: number;
  }>;
  generatedAt: string;
}

interface Diagnosis {
  id: number;
  message: string;
  category: string;
  severity: number;
  rootCause: string;
  suggestion: string;
  urgency: 'critical' | 'high' | 'medium' | 'low';
  relatedErrors: number[];
}

interface DiagnosisResult {
  diagnoses: Diagnosis[];
  healthStatus: string;
  summary: { critical: number; high: number; medium: number; low: number };
}

type AnalysisState = "idle" | "loading" | "done" | "error";

export function AnalysisPanel() {
  const { t } = useI18n();
  const [state, setState] = useState<AnalysisState>("idle");
  const [report, setReport] = useState<AnalysisReport | null>(null);
  const [diagnosis, setDiagnosis] = useState<DiagnosisResult | null>(null);
  const [aiResponse, setAiResponse] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [currentTool, setCurrentTool] = useState("");
  const [tokenUsage, setTokenUsage] = useState({ input: 0, output: 0 });

  const handleStartAnalysis = useCallback((e: Event) => {
    const { logs } = (e as CustomEvent).detail;
    setState("loading");
    setReport(null);
    setDiagnosis(null);
    setAiResponse("");
    setErrorMessage("");
    setCurrentTool("");
    setTokenUsage({ input: 0, output: 0 });
    startSSE(logs);
  }, []);

  const handleClear = useCallback(() => {
    setState("idle");
    setReport(null);
    setDiagnosis(null);
    setAiResponse("");
    setErrorMessage("");
    setCurrentTool("");
    setTokenUsage({ input: 0, output: 0 });
  }, []);

  const handleLoadHistory = useCallback((e: Event) => {
    const { report: reportJson } = (e as CustomEvent).detail;
    if (reportJson) {
      try {
        const data = JSON.parse(reportJson);
        setReport(data);
        setDiagnosis(null);
        setAiResponse("");
        setState("done");
      } catch {
        // If it's not JSON, show as AI response text
        setReport(null);
        setDiagnosis(null);
        setAiResponse(reportJson);
        setState("done");
      }
    }
  }, []);

  useEffect(() => {
    window.addEventListener("start-analysis", handleStartAnalysis);
    window.addEventListener("clear-analysis", handleClear);
    window.addEventListener("load-history-report", handleLoadHistory);
    return () => {
      window.removeEventListener("start-analysis", handleStartAnalysis);
      window.removeEventListener("clear-analysis", handleClear);
      window.removeEventListener("load-history-report", handleLoadHistory);
    };
  }, [handleStartAnalysis, handleClear, handleLoadHistory]);

  function startSSE(logs: string) {
    const controller = new AbortController();

    fetch("/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: logs }),
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const reader = response.body?.getReader();
        if (!reader) throw new Error("No response body");

        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            const data = line.slice(6);

            if (data === "[DONE]") {
              setState("done");
              window.dispatchEvent(new CustomEvent("analysis-complete"));
              return;
            }

            try {
              const parsed = JSON.parse(data);

              switch (parsed.type) {
                case "ping":
                  // Heartbeat, ignore
                  break;
                case "tool_call":
                  setCurrentTool(parsed.name);
                  break;
                case "tool_result":
                  setCurrentTool("");
                  // Extract report from generate_report result
                  if (parsed.name === "generate_report" && parsed.content) {
                    try {
                      const reportData = JSON.parse(parsed.content);
                      setReport(reportData);
                    } catch {}
                  }
                  // Extract diagnosis from diagnose_errors result
                  if (parsed.name === "diagnose_errors" && parsed.content) {
                    try {
                      const diagData = JSON.parse(parsed.content);
                      setDiagnosis(diagData);
                    } catch {}
                  }
                  break;
                case "ai_response":
                  setAiResponse((prev) => prev + parsed.content);
                  break;
                case "error_message":
                  setErrorMessage(parsed.content);
                  setState("error");
                  window.dispatchEvent(new CustomEvent("analysis-complete"));
                  break;
                case "usage":
                  setTokenUsage({ input: parsed.input_tokens || 0, output: parsed.output_tokens || 0 });
                  break;
              }
            } catch {}
          }
        }

        setState("done");
        window.dispatchEvent(new CustomEvent("analysis-complete"));
      })
      .catch((err) => {
        if (err.name !== "AbortError") {
          setErrorMessage(err.message);
          setState("error");
          window.dispatchEvent(new CustomEvent("analysis-complete"));
        }
      });
  }

  if (state === "idle") {
    return (
      <Card>
        <CardContent className="flex min-h-[400px] items-center justify-center p-6">
          <p className="text-center text-muted-foreground">
            {t.pasteHint}
          </p>
        </CardContent>
      </Card>
    );
  }

  if (state === "loading") {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t.analyzing}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {currentTool && (
              <div className="flex items-center gap-2">
                <div className="h-2 w-2 animate-pulse rounded-full bg-primary" />
                <span className="text-sm text-muted-foreground">
                  {t.running}: <span className="font-mono">{currentTool}</span>
                </span>
              </div>
            )}
            <div className="space-y-3">
              <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
              <div className="h-4 w-5/6 animate-pulse rounded bg-muted" />
              <div className="h-20 w-full animate-pulse rounded bg-muted" />
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (state === "error") {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg text-destructive">
            {t.analysisError}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-destructive">{errorMessage}</p>
        </CardContent>
      </Card>
    );
  }

  // state === "done"
  return (
    <div className="space-y-4">
      {report && (
        <>
          {/* Stat cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard label={t.totalEntries} value={report.summary.total} />
            <StatCard label={t.errors} value={report.summary.errors} variant="error" />
            <StatCard label={t.warnings} value={report.summary.warnings} variant="warning" />
            <StatCard label={t.info} value={report.summary.info} variant="info" />
          </div>

          {/* Severity distribution bar */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t.severityDistribution}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex h-6 w-full overflow-hidden rounded-full">
                {Object.entries(report.severityDistribution).map(
                  ([key, count]) => {
                    if (count === 0) return null;
                    const total = Object.values(report.severityDistribution).reduce((a, b) => a + b, 0);
                    const pct = (count / total) * 100;
                    const colors: Record<string, string> = {
                      critical: "bg-red-700",
                      error: "bg-red-500",
                      warning: "bg-yellow-500",
                      info: "bg-blue-500",
                      debug: "bg-gray-400",
                    };
                    return (
                      <div
                        key={key}
                        className={cn(colors[key] || "bg-gray-300")}
                        style={{ width: `${pct}%` }}
                        title={`${key}: ${count}`}
                      />
                    );
                  }
                )}
              </div>
              <ul className="mt-3 flex flex-wrap gap-3 text-xs">
                {Object.entries(report.severityDistribution)
                  .filter(([, v]) => v > 0)
                  .map(([key, count]) => (
                    <li key={key} className="flex items-center gap-1">
                      <span
                        className={cn("inline-block h-2 w-2 rounded-full", {
                          "bg-red-700": key === "critical",
                          "bg-red-500": key === "error",
                          "bg-yellow-500": key === "warning",
                          "bg-blue-500": key === "info",
                          "bg-gray-400": key === "debug",
                        })}
                      />
                      {key}: {count}
                    </li>
                  ))}
              </ul>
            </CardContent>
          </Card>

          {/* Category breakdown */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t.categoryBreakdown}</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2">
                {Object.entries(report.categoryBreakdown).map(([cat, count]) => (
                  <li key={cat} className="flex items-center justify-between">
                    <span className="text-sm capitalize">{cat}</span>
                    <Badge variant="default">{count}</Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          {/* Top errors */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t.topErrors}</CardTitle>
            </CardHeader>
            <CardContent>
              <ErrorList errors={report.topErrors} />
            </CardContent>
          </Card>
        </>
      )}

      {/* AI Diagnosis & Fix Suggestions */}
      {diagnosis && diagnosis.diagnoses.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">{t.diagnosis || 'Diagnosis & Recommendations'}</CardTitle>
              <Badge variant={diagnosis.healthStatus === 'critical' ? 'destructive' : diagnosis.healthStatus === 'degraded' ? 'default' : 'secondary'}>
                {diagnosis.healthStatus}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {diagnosis.diagnoses.map((diag) => (
                <div key={diag.id} className={cn("rounded-lg border p-3", {
                  "border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950/30": diag.urgency === 'critical',
                  "border-orange-200 bg-orange-50 dark:border-orange-800 dark:bg-orange-950/30": diag.urgency === 'high',
                  "border-yellow-200 bg-yellow-50 dark:border-yellow-800 dark:bg-yellow-950/30": diag.urgency === 'medium',
                  "border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-950/30": diag.urgency === 'low',
                })}>
                  <div className="flex items-start gap-2 mb-2">
                    <Badge variant={diag.urgency === 'critical' || diag.urgency === 'high' ? 'destructive' : 'secondary'} className="shrink-0 text-[10px]">
                      {diag.urgency}
                    </Badge>
                    <p className="text-sm font-medium">{diag.message}</p>
                  </div>
                  <div className="ml-0 space-y-1.5">
                    <div>
                      <p className="text-xs font-medium text-muted-foreground">{t.rootCause || 'Root Cause'}</p>
                      <p className="text-xs">{diag.rootCause}</p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-muted-foreground">{t.suggestion || 'Fix Suggestion'}</p>
                      <pre className="text-xs whitespace-pre-wrap text-muted-foreground">{diag.suggestion}</pre>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* AI Response */}
      {aiResponse && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t.aiAnalysis}</CardTitle>
          </CardHeader>
          <CardContent>
            <pre className="max-h-[300px] overflow-auto whitespace-pre-wrap rounded-md bg-muted p-4 font-mono text-xs">
              {aiResponse}
            </pre>
          </CardContent>
        </Card>
      )}

      {/* Token Usage */}
      <TokenUsage inputTokens={tokenUsage.input} outputTokens={tokenUsage.output} />
    </div>
  );
}
