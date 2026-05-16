"use client";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

interface ErrorEntry {
  timestamp: string;
  message: string;
  category: string;
  severity: number;
}

interface ErrorListProps {
  errors: ErrorEntry[];
}

export function ErrorList({ errors }: ErrorListProps) {
  const { t } = useI18n();

  if (errors.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">{t.noErrorsFound}</p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b">
            <th className="px-2 py-2 text-left font-medium text-muted-foreground">
              {t.time}
            </th>
            <th className="px-2 py-2 text-left font-medium text-muted-foreground">
              {t.message}
            </th>
            <th className="px-2 py-2 text-left font-medium text-muted-foreground">
              {t.category}
            </th>
            <th className="px-2 py-2 text-left font-medium text-muted-foreground">
              {t.severity}
            </th>
          </tr>
        </thead>
        <tbody>
          {errors.map((error, index) => (
            <tr key={index} className="border-b last:border-0">
              <td className="px-2 py-2 whitespace-nowrap font-mono text-xs">
                {error.timestamp || "—"}
              </td>
              <td className="px-2 py-2 max-w-[200px] truncate">
                {error.message}
              </td>
              <td className="px-2 py-2">
                <Badge variant="default">{error.category}</Badge>
              </td>
              <td className="px-2 py-2">
                <Badge
                  variant={error.severity >= 5 ? "error" : "warning"}
                >
                  {error.severity >= 5 ? t.critical : t.error}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
