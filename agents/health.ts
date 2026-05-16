export async function onRequest(context: any) {
  return new Response(
    JSON.stringify({
      status: 'ok',
      service: 'log-organizer',
      timestamp: new Date().toISOString(),
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    }
  );
}
