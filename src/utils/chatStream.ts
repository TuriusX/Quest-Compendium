/**
 * A chat reply read as it's written (chatMode.ts, server.ts chatRoute): lines of JSON ("text" pieces to add or replace,
 * "reset", "searching", "step" (what it's doing before it writes), then "done" with the status and the usual answer body). onText gets the reply so far each time
 * it grows. The result is the same Response the app gets without streaming (the "done" body, with its status), so the
 * rest of the answer handling is unchanged. A server that didn't stream (an older one, an error before the reply
 * started) is passed through as it is.
 */
export async function readChatStream(res: Response, onText: (text: string) => void, onSearching?: () => void, onHeard?: (words: string) => void, onStep?: (step: string) => void): Promise<Response> {
  if (!res.ok || !res.body || !/ndjson/i.test(res.headers.get('content-type') || '')) return res;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '', shown = '';
  let done: any = null;
  const take = (line: string) => {
    if (!line.trim()) return;
    let e: any;
    try { e = JSON.parse(line); } catch { return; }
    if (e.t === 'text') {
      shown = typeof e.replace === 'string' ? e.replace : shown + String(e.add || '');
      onText(shown);
    } else if (e.t === 'reset') {
      shown = '';
      onText('');
    } else if (e.t === 'searching') {
      onSearching?.();
    } else if (e.t === 'step' && typeof e.text === 'string') {
      // What the answer is doing before it's written (Dec 1 2026): "Tracking Barcus's travels".
      onStep?.(e.text);
    } else if (e.t === 'heard' && typeof e.text === 'string') {
      onHeard?.(e.text);
    } else if (e.t === 'done') {
      done = e;
    }
  };
  for (;;) {
    const { value, done: end } = await reader.read();
    if (value) buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) { take(buf.slice(0, nl)); buf = buf.slice(nl + 1); }
    if (end) break;
  }
  take(buf + decoder.decode());
  if (!done) return new Response(JSON.stringify({ error: 'The reply was cut off. Please try again.' }), { status: 502, headers: { 'Content-Type': 'application/json' } });
  const { t: _t, status, ...body } = done;
  return new Response(JSON.stringify(body), { status: Number(status) || 200, headers: { 'Content-Type': 'application/json' } });
}
