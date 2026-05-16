/**
 * Log Analysis Agent — Streaming analysis with deepagents.
 *
 * Uses createDeepAgent with 3 tools (parse → classify → report) + middleware.
 * Persists results via context.store (Memory) and @edgeone/pages-blob.
 */
import { AIMessageChunk, ToolMessage, tool } from 'langchain';
import { modelRetryMiddleware, modelCallLimitMiddleware, toolRetryMiddleware, toolCallLimitMiddleware } from 'langchain';
import { createDeepAgent } from 'deepagents';
import { getStore } from '@edgeone/pages-blob';
import { z } from 'zod';
import { createModel, createLogger, sseEvent } from './_shared';

type Agent = ReturnType<typeof createDeepAgent>;

const logger = createLogger('analyze');

const SYSTEM_PROMPT = `You are a log analysis expert. Parse the provided logs, classify each entry by severity and category, compute statistics, diagnose errors, and generate actionable recommendations.

When given log content, use the tools in this order:
1. parse_logs - to extract structured entries from raw log text
2. classify_entries - to classify each entry by severity and category
3. generate_report - to compute stats and produce a formatted report
4. diagnose_errors - to analyze top errors, identify root causes, and suggest fixes

IMPORTANT RULES:
- ONLY use parse_logs, classify_entries, generate_report, and diagnose_errors tools
- Do NOT use any other tools (ls, read_file, write_file, grep, glob, execute, write_todos, etc.)
- Pass the COMPLETE JSON output from one tool as input to the next tool
- After diagnose_errors completes, provide a brief text summary of the overall health status`;

// ─── Tools ───────────────────────────────────────────────────────────────────

const parseLogs = tool(
  async ({ logContent }: { logContent: string }) => {
    const lines = logContent.split('\n').filter((l) => l.trim());
    const entries = lines.map((line, index) => {
      // Nginx format
      const nginxMatch = line.match(/^(\S+)\s+\S+\s+\S+\s+\[([^\]]+)\]\s+"([^"]+)"\s+(\d+)\s+(\d+)/);
      if (nginxMatch) {
        const status = parseInt(nginxMatch[4]);
        let level = 'info';
        if (status >= 500) level = 'error';
        else if (status >= 400) level = 'warning';
        return { id: index, timestamp: nginxMatch[2], source: nginxMatch[1], message: nginxMatch[3], level, raw: line };
      }

      // JSON format
      try {
        const parsed = JSON.parse(line);
        if (parsed.level || parsed.msg || parsed.message) {
          return {
            id: index,
            timestamp: parsed.timestamp || parsed.time || parsed.ts || '',
            source: parsed.service || parsed.source || parsed.logger || 'app',
            message: parsed.msg || parsed.message || '',
            level: (parsed.level || 'info').toLowerCase(),
            raw: line,
          };
        }
      } catch {}
      console.log("23213");
      // Syslog/app format
      const appMatch = line.match(/\[?(ERROR|WARN|WARNING|INFO|DEBUG|FATAL|CRITICAL)\]?\s*[-:]?\s*(.*)/i);
      if (appMatch) {
        const levelStr = appMatch[1].toLowerCase();
        let level = 'info';
        if (['error', 'fatal', 'critical'].includes(levelStr)) level = 'error';
        else if (['warn', 'warning'].includes(levelStr)) level = 'warning';
        else if (levelStr === 'debug') level = 'debug';
        const timestampMatch = line.match(/\d{4}[-/]\d{2}[-/]\d{2}[\sT]\d{2}:\d{2}:\d{2}/);
        return { id: index, timestamp: timestampMatch ? timestampMatch[0] : '', source: 'app', message: appMatch[2].trim(), level, raw: line };
      }

      return { id: index, timestamp: '', source: 'unknown', message: line, level: 'info', raw: line };
    });

    return JSON.stringify({ entries, total: entries.length });
  },
  {
    name: 'parse_logs',
    description: 'Parse raw log text into structured entries. Supports nginx, JSON, and application log formats.',
    schema: z.object({ logContent: z.string().describe('Raw log text to parse') }),
  }
);

const classifyEntries = tool(
  async ({ entriesJson }: { entriesJson: string }) => {
    const parsed = JSON.parse(entriesJson);
    // Handle both formats: { entries: [...] } or direct array [...]
    const entries = Array.isArray(parsed) ? parsed : (parsed.entries || []);
    const classified = entries.map((entry: any) => {
      let severity = 2;
      if (entry.level === 'debug') severity = 1;
      else if (entry.level === 'info') severity = 2;
      else if (entry.level === 'warning') severity = 3;
      else if (entry.level === 'error') severity = 4;
      else if (entry.level === 'critical' || entry.level === 'fatal') severity = 5;

      let category = 'general';
      const msg = (entry.message || '').toLowerCase();
      if (msg.includes('database') || msg.includes('sql') || msg.includes('db') || msg.includes('query') || msg.includes('connection pool')) category = 'database';
      else if (msg.includes('network') || msg.includes('timeout') || msg.includes('connection') || msg.includes('dns') || msg.includes('socket')) category = 'network';
      else if (msg.includes('auth') || msg.includes('login') || msg.includes('password') || msg.includes('token') || msg.includes('permission') || msg.includes('401') || msg.includes('403')) category = 'auth';
      else if (msg.includes('slow') || msg.includes('latency') || msg.includes('memory') || msg.includes('cpu') || msg.includes('performance') || msg.includes('took')) category = 'performance';

      return { ...entry, severity, category };
    });

    const summary = {
      total: classified.length,
      errors: classified.filter((e: any) => e.severity >= 4).length,
      warnings: classified.filter((e: any) => e.severity === 3).length,
      info: classified.filter((e: any) => e.severity <= 2).length,
    };

    return JSON.stringify({ entries: classified, summary });
  },
  {
    name: 'classify_entries',
    description: 'Classify parsed log entries by severity (1-5) and category (database/network/auth/performance/general).',
    schema: z.object({ entriesJson: z.string().describe('JSON string of parsed entries from parse_logs') }),
  }
);

const generateReport = tool(
  async ({ classifiedJson }: { classifiedJson: string }) => {
    const parsed = JSON.parse(classifiedJson);
    const entries = Array.isArray(parsed) ? parsed : (parsed.entries || []);
    const summary = parsed.summary || {
      total: entries.length,
      errors: entries.filter((e: any) => e.severity >= 4).length,
      warnings: entries.filter((e: any) => e.severity === 3).length,
      info: entries.filter((e: any) => e.severity <= 2).length,
    };

    const categories: Record<string, number> = {};
    entries.forEach((e: any) => { categories[e.category] = (categories[e.category] || 0) + 1; });

    const severityDist: Record<string, number> = { critical: 0, error: 0, warning: 0, info: 0, debug: 0 };
    entries.forEach((e: any) => {
      if (e.severity === 5) severityDist.critical++;
      else if (e.severity === 4) severityDist.error++;
      else if (e.severity === 3) severityDist.warning++;
      else if (e.severity === 2) severityDist.info++;
      else severityDist.debug++;
    });

    const errors = entries.filter((e: any) => e.severity >= 4).slice(0, 10).map((e: any) => ({
      timestamp: e.timestamp, message: e.message, category: e.category, severity: e.severity,
    }));

    return JSON.stringify({ summary, severityDistribution: severityDist, categoryBreakdown: categories, topErrors: errors, generatedAt: new Date().toISOString() });
  },
  {
    name: 'generate_report',
    description: 'Generate analysis report from classified entries with stats, distributions, and top errors.',
    schema: z.object({ classifiedJson: z.string().describe('JSON string of classified entries from classify_entries') }),
  }
);

// Tool: diagnose_errors — AI-driven root cause analysis + fix suggestions
const diagnoseErrors = tool(
  async ({ reportJson }: { reportJson: string }) => {
    const parsed = JSON.parse(reportJson);
    const topErrors = parsed.topErrors || [];

    // Knowledge base of common patterns → diagnosis
    const diagnoses = topErrors.map((error: any, index: number) => {
      const msg = (error.message || '').toLowerCase();
      let rootCause = '';
      let suggestion = '';
      let urgency: 'critical' | 'high' | 'medium' | 'low' = 'medium';
      let relatedErrors: number[] = [];

      // Database issues
      if (msg.includes('connection pool') || msg.includes('pool exhausted')) {
        rootCause = 'Database connection pool reached maximum capacity. All connections are in use and new requests cannot acquire a connection.';
        suggestion = '1. Increase pool size (max_connections)\n2. Add connection timeout to release stale connections\n3. Review long-running queries holding connections\n4. Consider read replicas to distribute load';
        urgency = 'critical';
      } else if (msg.includes('replication lag')) {
        rootCause = 'Database replica is falling behind the primary, possibly due to high write throughput or slow network between nodes.';
        suggestion = '1. Check primary write load and optimize heavy write operations\n2. Verify network bandwidth between primary and replica\n3. Consider parallel replication threads\n4. Temporarily redirect reads to primary if lag exceeds threshold';
        urgency = 'high';
      }
      // Network issues
      else if (msg.includes('dns') && msg.includes('timeout')) {
        rootCause = 'DNS resolution is timing out for an internal service, indicating DNS server overload or misconfigured DNS cache.';
        suggestion = '1. Check DNS server health and query load\n2. Increase DNS cache TTL for internal services\n3. Add local DNS cache (e.g., dnsmasq)\n4. Verify service discovery configuration';
        urgency = 'high';
      } else if (msg.includes('socket') && msg.includes('reset')) {
        rootCause = 'TCP connection was forcibly closed by the remote peer, often due to server crash, firewall rule, or connection idle timeout.';
        suggestion = '1. Check target server health and logs\n2. Verify firewall/security group rules\n3. Add TCP keepalive to detect dead connections\n4. Implement connection retry with exponential backoff';
        urgency = 'high';
      } else if (msg.includes('redis') && msg.includes('unreachable')) {
        rootCause = 'Redis cluster node is not responding, possibly due to node crash, network partition, or memory exhaustion.';
        suggestion = '1. Check Redis node status and memory usage\n2. Verify cluster topology and slot assignment\n3. Ensure Sentinel/cluster failover is configured\n4. Add circuit breaker for graceful degradation';
        urgency = 'critical';
      }
      // Auth issues
      else if (msg.includes('token') && msg.includes('expired')) {
        rootCause = 'Authentication token has expired, either due to normal TTL expiry or clock skew between services.';
        suggestion = '1. Implement token refresh before expiry\n2. Check NTP synchronization between services\n3. Consider extending token TTL if refresh is unreliable\n4. Add graceful re-authentication flow';
        urgency = 'medium';
      } else if (msg.includes('401') || msg.includes('403') || msg.includes('permission')) {
        rootCause = 'Authentication or authorization failure. Client credentials are invalid or insufficient permissions.';
        suggestion = '1. Verify client credentials and token validity\n2. Check RBAC/permission configuration\n3. Review recent permission policy changes\n4. Check if service account credentials were rotated';
        urgency = 'medium';
      }
      // Performance issues
      else if (msg.includes('oom') || msg.includes('memory')) {
        rootCause = 'Process exceeded memory limits, triggering OOM killer. Likely caused by memory leak, large data processing, or insufficient resource allocation.';
        suggestion = '1. Profile memory usage to identify leaks\n2. Increase memory limits if workload justifies it\n3. Implement streaming for large data processing\n4. Add memory usage alerting at 80% threshold';
        urgency = 'critical';
      } else if (msg.includes('slow') || msg.includes('took') || msg.includes('latency')) {
        rootCause = 'Operation taking longer than expected, possibly due to unoptimized queries, missing indexes, or resource contention.';
        suggestion = '1. Add database indexes for slow queries\n2. Implement query result caching\n3. Profile the slow code path\n4. Consider async processing for non-critical operations';
        urgency = 'medium';
      }
      // HTTP errors
      else if (msg.includes('500') || msg.includes('503')) {
        rootCause = 'Server returned an error response. 500 indicates unhandled exception, 503 indicates service unavailable (overloaded or in maintenance).';
        suggestion = '1. Check application logs for stack traces\n2. Verify upstream service health\n3. Review recent deployments for regressions\n4. Check resource utilization (CPU, memory, connections)';
        urgency = 'high';
      }
      // Data integrity
      else if (msg.includes('checksum') || msg.includes('integrity') || msg.includes('corrupt')) {
        rootCause = 'Data integrity verification failed, indicating potential data corruption from hardware failure, interrupted writes, or software bugs.';
        suggestion = '1. Immediately isolate affected data and prevent further writes\n2. Restore from last known good backup\n3. Run filesystem consistency check\n4. Investigate hardware health (disk SMART status)';
        urgency = 'critical';
      }
      // Generic
      else {
        rootCause = 'Error requires further investigation. Check application logs and monitoring dashboards for more context.';
        suggestion = '1. Correlate with other metrics (CPU, memory, network)\n2. Check if error is transient or persistent\n3. Review recent changes (deployments, config updates)\n4. Enable verbose logging for affected component';
        urgency = error.severity >= 5 ? 'critical' : 'medium';
      }

      // Detect related errors (same category or similar messages)
      topErrors.forEach((other: any, otherIdx: number) => {
        if (otherIdx !== index && other.category === error.category) {
          relatedErrors.push(otherIdx);
        }
      });

      return {
        id: index,
        message: error.message,
        category: error.category,
        severity: error.severity,
        timestamp: error.timestamp,
        rootCause,
        suggestion,
        urgency,
        relatedErrors: relatedErrors.slice(0, 3),
      };
    });

    // Overall health assessment
    const criticalCount = diagnoses.filter((d: any) => d.urgency === 'critical').length;
    const highCount = diagnoses.filter((d: any) => d.urgency === 'high').length;
    let healthStatus = 'healthy';
    if (criticalCount > 0) healthStatus = 'critical';
    else if (highCount > 2) healthStatus = 'degraded';
    else if (highCount > 0) healthStatus = 'warning';

    return JSON.stringify({
      diagnoses,
      healthStatus,
      summary: {
        critical: criticalCount,
        high: highCount,
        medium: diagnoses.filter((d: any) => d.urgency === 'medium').length,
        low: diagnoses.filter((d: any) => d.urgency === 'low').length,
      },
      generatedAt: new Date().toISOString(),
    });
  },
  {
    name: 'diagnose_errors',
    description: 'Analyze top errors from the report, identify root causes, suggest fixes, and assess overall system health. Input is the JSON output from generate_report.',
    schema: z.object({ reportJson: z.string().describe('JSON string from generate_report containing topErrors array') }),
  }
);

// ─── Agent ───────────────────────────────────────────────────────────────────

let agent: Agent | null = null;

function getAgent(): Agent {
  if (!agent) {
    logger.log('Initializing agent...');
    agent = createDeepAgent({
      model: createModel(),
      systemPrompt: SYSTEM_PROMPT,
      tools: [parseLogs, classifyEntries, generateReport, diagnoseErrors],
      middleware: [
        modelRetryMiddleware({ maxRetries: 3 }),
        modelCallLimitMiddleware({ runLimit: 30 }),
        toolRetryMiddleware({ maxRetries: 2, tools: ['parse_logs', 'classify_entries', 'generate_report', 'diagnose_errors'] }),
        toolCallLimitMiddleware({ toolName: 'parse_logs', runLimit: 5 }),
        toolCallLimitMiddleware({ toolName: 'classify_entries', runLimit: 5 }),
        toolCallLimitMiddleware({ toolName: 'generate_report', runLimit: 5 }),
        toolCallLimitMiddleware({ toolName: 'diagnose_errors', runLimit: 3 }),
      ],
    });
  }
  return agent;
}

// ─── Blob Store ──────────────────────────────────────────────────────────────

function getAnalysisStore() {
  const projectId = process.env.BLOB_PROJECT_ID;
  const token = process.env.BLOB_TOKEN;
  if (projectId && token) return getStore({ name: 'log-analyses', projectId, token });
  try { return getStore('log-analyses'); } catch { return null; }
}

// ─── Streaming ───────────────────────────────────────────────────────────────

async function* eventStream(agentInstance: Agent, userMessage: string, signal?: AbortSignal): AsyncGenerator<string> {
  let inputTokens = 0;
  let outputTokens = 0;
  let reportContent = '';

  try {
    logger.log(`Starting analysis: "${userMessage.slice(0, 80)}"`);
    const stream = await agentInstance.stream(
      { messages: [{ role: 'user', content: userMessage }] },
      { streamMode: 'messages', signal }
    );

    for await (const chunk of stream) {
      if (signal?.aborted) break;
      const [message] = chunk;

      if (AIMessageChunk.isInstance(message) && message.tool_call_chunks?.length) {
        for (const tc of message.tool_call_chunks) {
          if (tc.name) {
            logger.log(`tool call: ${tc.name}`);
            yield sseEvent({ type: 'tool_call', name: tc.name });
          }
        }
        continue;
      }

      if (ToolMessage.isInstance(message)) {
        logger.log(`tool result [${message.name}]: ${message.text?.slice(0, 150)}`);
        yield sseEvent({ type: 'tool_result', name: message.name, content: message.text });
        // Capture report for persistence
        if (message.name === 'generate_report') {
          reportContent = message.text || '';
        }
        continue;
      }

      if (AIMessageChunk.isInstance(message) && message.text) {
        const cleaned = message.text.replace(/\n{3,}/g, '\n\n');
        if (cleaned) yield sseEvent({ type: 'ai_response', content: cleaned });
      }

      if (AIMessageChunk.isInstance(message) && (message as any).usage_metadata) {
        const usage = (message as any).usage_metadata;
        inputTokens += usage.input_tokens || 0;
        outputTokens += usage.output_tokens || 0;
      }
    }

    yield sseEvent({ type: 'usage', input_tokens: inputTokens, output_tokens: outputTokens, total_tokens: inputTokens + outputTokens });
    logger.log('Stream completed');
  } catch (e: unknown) {
    const error = e as Error;
    if (error.name === 'AbortError' || signal?.aborted) {
      logger.log('Aborted by user');
    } else if (error.message?.includes('terminated')) {
      logger.log('Stream terminated by runtime');
    } else {
      logger.error('Error:', error.message);
      yield sseEvent({ type: 'error_message', content: error.message });
    }
  }

  yield "data: [DONE]\n\n";

  // Return report content for persistence
  return reportContent;
}

// ─── Handler ─────────────────────────────────────────────────────────────────

export async function onRequest(context: any) {
  const { request, store, conversation_id } = context;
  const { message } = request?.body ?? {};

  if (!message) {
    return new Response('Missing log content', { status: 400 });
  }

  const signal = request?.signal as AbortSignal | undefined;
  const agentInstance = getAgent();

  // Save input to Memory
  if (store) {
    try { await store.appendMessage({ conversationId: conversation_id, role: 'user', content: message.slice(0, 10000), metadata: { type: 'log_input' } }); } catch {}
  }

  const encoder = new TextEncoder();
  let reportContent = '';

  const readable = new ReadableStream({
    async start(controller) {
      const heartbeat = setInterval(() => {
        try { controller.enqueue(encoder.encode(sseEvent({ type: 'ping', ts: Date.now() }))); } catch {}
      }, 5_000);

      try {
        const gen = eventStream(agentInstance, `Analyze the following logs:\n\n${message}`, signal);
        let result = await gen.next();
        while (!result.done) {
          if (signal?.aborted) break;
          controller.enqueue(encoder.encode(result.value));
          result = await gen.next();
        }
        // Generator return value is the report content
        if (result.value) reportContent = result.value;
      } catch (e) {
        const error = e as Error;
        if (error.name !== 'AbortError' && !signal?.aborted) {
          controller.enqueue(encoder.encode(sseEvent({ type: 'error_message', content: error.message })));
        }
      } finally {
        clearInterval(heartbeat);
        controller.close();
      }

      // Persist results after stream completes
      if (reportContent) {
        // Save to Memory
        if (store) {
          try { await store.appendMessage({ conversationId: conversation_id, role: 'assistant', content: reportContent, metadata: { type: 'log_report' } }); } catch {}
        }
        // Archive to Blob
        try {
          const analysisStore = getAnalysisStore();
          if (analysisStore) {
            await analysisStore.setJSON(`analysis-${conversation_id}-${Date.now()}`, {
              report: reportContent,
              logPreview: message.slice(0, 500),
              createdAt: new Date().toISOString(),
              conversationId: conversation_id,
            });
            logger.log('Analysis archived to Blob');
          }
        } catch (e) { logger.log('Blob archive skipped:', (e as Error).message); }
      }
    },
    cancel() { logger.log('Client disconnected'); },
  });

  return new Response(readable, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' },
  });
}
// trigger
