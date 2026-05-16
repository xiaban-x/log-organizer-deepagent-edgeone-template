/**
 * Analysis History — CRUD for archived log analyses (Blob storage).
 */
import { getStore } from '@edgeone/pages-blob';
import { createLogger } from './_shared';

const logger = createLogger('history');

function getAnalysisStore() {
    const projectId = process.env.BLOB_PROJECT_ID;
    const token = process.env.BLOB_TOKEN;
    if (projectId && token) return getStore({ name: 'log-analyses', projectId, token });
    try { return getStore('log-analyses'); } catch { return null; }
}

function json(data: unknown, status = 200) {
    return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=UTF-8' } });
}

export async function onRequest(context: any) {
    const { request } = context;
    const { action } = request?.body ?? {};

    try {
        const store = getAnalysisStore();
        if (!store) return json({ error: 'Blob storage not available (deploy to EdgeOne Pages for persistence)' }, 503);

        switch (action) {
            case 'list': {
                const result = await store.list({ prefix: 'analysis-' });
                const analyses: Array<{ id: string; logPreview: string; createdAt: string }> = [];
                for (const item of (result as any).blobs || []) {
                    try {
                        const data = await store.get(item.key, { type: 'json' }) as any;
                        if (data) analyses.push({ id: item.key, logPreview: data.logPreview || '', createdAt: data.createdAt || '' });
                    } catch {}
                }
                analyses.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
                return json({ analyses });
            }

            case 'get': {
                const { id } = request?.body ?? {};
                if (!id) return json({ error: 'Missing id' }, 400);
                const data = await store.get(id, { type: 'json' });
                if (!data) return json({ error: 'Analysis not found' }, 404);
                return json({ analysis: data });
            }

            case 'delete': {
                const { id } = request?.body ?? {};
                if (!id) return json({ error: 'Missing id' }, 400);
                await store.delete(id);
                logger.log('Deleted analysis:', id);
                return json({ success: true });
            }

            default:
                return json({ error: 'Unknown action. Use: list, get, delete' }, 400);
        }
    } catch (e) {
        logger.error((e as Error).message);
        return json({ error: (e as Error).message }, 500);
    }
}
