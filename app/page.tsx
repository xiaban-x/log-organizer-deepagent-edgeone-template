"use client";

import { LogInput } from "./components/log-input";
import { AnalysisPanel } from "./components/analysis-panel";
import { HistoryPanel } from "./components/history-panel";
import { LanguageToggle } from "@/components/ui/language-toggle";
import { useI18n } from "@/lib/i18n";

export default function DashboardPage() {
  const { t } = useI18n();

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="container mx-auto px-4 py-6 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-foreground">{t.title}</h1>
            <p className="mt-1 text-muted-foreground">{t.description}</p>
          </div>
          <LanguageToggle />
        </div>
      </header>
      <main className="container mx-auto px-4 py-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <section aria-label="Log input" className="space-y-4">
            <LogInput />
            <HistoryPanel />
          </section>
          <section aria-label="Analysis results">
            <AnalysisPanel />
          </section>
        </div>
      </main>
    </div>
  );
}
