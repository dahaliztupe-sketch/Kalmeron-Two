/**
 * SSE framing and terminal-state helpers for the chat client.
 *
 * The chat bubble used to leave its "thinking" state only on a parsed `done`
 * event. A 200 whose body ended without one, or a body that was not SSE at
 * all, left the bubble spinning forever while the credits stayed spent. These
 * helpers make every ending explicit so the UI can always say what happened.
 */

export interface SseEvent {
  event: string;
  data: string;
}

/** Events that end a turn. Anything else is progress. */
export function isTerminalEvent(event: string): boolean {
  return event === 'done' || event === 'error';
}

/**
 * Split a decoded buffer into complete SSE blocks.
 * `rest` is the trailing partial block, to be prepended to the next chunk.
 */
export function parseSseBlocks(buffer: string): { events: SseEvent[]; rest: string } {
  const events: SseEvent[] = [];
  const parts = buffer.split('\n\n');
  const rest = parts.pop() ?? '';
  for (const block of parts) {
    if (!block.trim()) continue;
    let event = 'message';
    let data = '';
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data += line.slice(5).trim();
    }
    if (!data) continue;
    events.push({ event, data });
  }
  return { events, rest };
}

export type StreamOutcome = 'complete' | 'incomplete';

/**
 * How a finished read loop ended. A stream that closes without a terminal
 * event is incomplete: the user got nothing they can read, so the UI must
 * stop pretending an answer is still coming.
 */
export function streamOutcome(sawTerminalEvent: boolean): StreamOutcome {
  return sawTerminalEvent ? 'complete' : 'incomplete';
}

/** True when a response is not an SSE stream and must not be read as one. */
export function isNonSseResponse(contentType: string | null): boolean {
  return !contentType || !contentType.toLowerCase().includes('text/event-stream');
}
