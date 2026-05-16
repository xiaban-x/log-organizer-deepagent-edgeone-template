/**
 * Shared utilities for log-organizer agent endpoints.
 */
import { ChatOpenAI } from "@langchain/openai";

let cachedModel: ChatOpenAI | null = null;

export function createModel(): ChatOpenAI {
  if (cachedModel) return cachedModel;

  const headers: Record<string, string> = {};

  cachedModel = new ChatOpenAI({
    model: process.env.AI_MODEL || "@Pages/deepseek-v4-flash",
    apiKey: process.env.AI_GATEWAY_API_KEY!,
    configuration: {
      baseURL: process.env.AI_GATEWAY_BASE_URL!,
      defaultHeaders: headers,
    },
    timeout: 300_000,
  });

  return cachedModel;
}

export function createLogger(name: string) {
  return {
    log(...args: unknown[]) {
      console.log(`[${name}][${new Date().toISOString()}]`, ...args);
    },
    error(...args: unknown[]) {
      console.error(`[${name}][${new Date().toISOString()}]`, ...args);
    },
  };
}

export function sseEvent(data: Record<string, unknown>): string {
  return `data: ${JSON.stringify(data)}\n\n`;
}
