import { modelRetryMiddleware, modelCallLimitMiddleware } from "langchain";
import { createDeepAgent } from "deepagents";
import { createModel, createLogger } from './_shared';

type Agent = ReturnType<typeof createDeepAgent>;

const logger = createLogger('test');

let agent: Agent | null = null;

function getAgent(): Agent {
    if (!agent) {
        agent = createDeepAgent({
            model: createModel(),
            systemPrompt: "You are a test assistant. Reply with a short sentence to confirm you are working.",
            middleware: [
                modelRetryMiddleware({ maxRetries: 2 }),
                modelCallLimitMiddleware({ runLimit: 5 }),
            ],
        });
    }
    return agent;
}

export async function onRequest(context: any) {
    const { request } = context;
    const { message } = request?.body ?? {};
    logger.log("test message:", message);

    if (!message) {
        return new Response(JSON.stringify({ error: "Missing message" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
        });
    }

    try {
        const a = getAgent();
        logger.log("Calling invoke (no tools, no streaming)...");
        const result = await a.invoke(
            { messages: [{ role: "user", content: message }] },
        );
        const messages = (result as any).messages;
        const reply = messages[messages.length - 1].content;
        logger.log("Reply:", reply);

        return new Response(JSON.stringify({ status: "ok", model: process.env.AI_MODEL || "@Pages/deepseek-v4-flash", reply }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
        });
    } catch (e: any) {
        logger.error("Error:", e.message);
        return new Response(JSON.stringify({ status: "error", model: process.env.AI_MODEL || "@Pages/deepseek-v4-flash", error: e.message }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
        });
    }
}
