"use client";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: string;
  value: number | string;
  variant?: "default" | "error" | "warning" | "info";
}

export function StatCard({ label, value, variant = "default" }: StatCardProps) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <p
          className={cn("mt-1 text-2xl font-bold", {
            "text-foreground": variant === "default",
            "text-red-600 dark:text-red-400": variant === "error",
            "text-yellow-600 dark:text-yellow-400": variant === "warning",
            "text-blue-600 dark:text-blue-400": variant === "info",
          })}
        >
          {value}
        </p>
      </CardContent>
    </Card>
  );
}
