export async function onRequest(context: any) {
  const { run_id: runId } = context;

  return new Response(
    JSON.stringify({
      status: 'stopped',
      runId,
      timestamp: new Date().toISOString(),
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    }
  );
}
