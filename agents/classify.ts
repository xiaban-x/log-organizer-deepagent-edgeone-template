import { z } from 'zod';

interface ClassifiedEntry {
  id: number;
  timestamp: string;
  source: string;
  message: string;
  level: string;
  severity: number;
  category: string;
}

const logger = {
  log(...args: unknown[]) {
    console.log(`[classify][${new Date().toISOString()}]`, ...args);
  },
  error(...args: unknown[]) {
    console.error(`[classify][${new Date().toISOString()}]`, ...args);
  },
};

function parseAndClassify(logContent: string): { entries: ClassifiedEntry[]; summary: { total: number; errors: number; warnings: number; info: number } } {
  const lines = logContent.split('\n').filter((l) => l.trim());

  const entries: ClassifiedEntry[] = lines.map((line, index) => {
    let level = 'info';
    let message = line;
    let timestamp = '';
    let source = 'unknown';

    // Detect level from line content
    const levelMatch = line.match(/\b(ERROR|WARN|WARNING|INFO|DEBUG|FATAL|CRITICAL)\b/i);
    if (levelMatch) {
      const l = levelMatch[1].toLowerCase();
      if (['error', 'fatal', 'critical'].includes(l)) level = 'error';
      else if (['warn', 'warning'].includes(l)) level = 'warning';
      else if (l === 'debug') level = 'debug';
      else level = 'info';
    }

    // Try JSON
    try {
      const parsed = JSON.parse(line);
      if (parsed.level) level = parsed.level.toLowerCase();
      if (parsed.msg || parsed.message) message = parsed.msg || parsed.message;
      if (parsed.timestamp || parsed.time) timestamp = parsed.timestamp || parsed.time;
      source = parsed.service || parsed.source || 'app';
    } catch {}

    // Detect HTTP status codes
    const statusMatch = line.match(/"\s+(\d{3})\s/);
    if (statusMatch) {
      const status = parseInt(statusMatch[1]);
      if (status >= 500) level = 'error';
      else if (status >= 400) level = 'warning';
    }

    // Severity
    let severity = 2;
    if (level === 'debug') severity = 1;
    else if (level === 'info') severity = 2;
    else if (level === 'warning') severity = 3;
    else if (level === 'error') severity = 4;
    else if (level === 'critical' || level === 'fatal') severity = 5;

    // Category
    let category = 'general';
    const msg = message.toLowerCase();
    if (msg.includes('database') || msg.includes('sql') || msg.includes('query')) category = 'database';
    else if (msg.includes('timeout') || msg.includes('connection') || msg.includes('network')) category = 'network';
    else if (msg.includes('auth') || msg.includes('login') || msg.includes('token') || msg.includes('permission')) category = 'auth';
    else if (msg.includes('slow') || msg.includes('latency') || msg.includes('memory') || msg.includes('cpu')) category = 'performance';

    return { id: index, timestamp, source, message, level, severity, category };
  });

  const summary = {
    total: entries.length,
    errors: entries.filter((e) => e.severity >= 4).length,
    warnings: entries.filter((e) => e.severity === 3).length,
    info: entries.filter((e) => e.severity <= 2).length,
  };

  return { entries, summary };
}

export async function onRequest(context: any) {
  const { request } = context;
  const { message } = request?.body ?? {};


  if (!message) {
    return new Response(JSON.stringify({ error: 'Missing log content' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    });
  }

  logger.log(`classifying ${message.length} chars of logs`);

  try {
    const result = parseAndClassify(message);
    logger.log(`classified ${result.summary.total} entries`);

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    });
  } catch (e) {
    const error = e as Error;
    logger.error('classification error:', error.message);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    });
  }
}
