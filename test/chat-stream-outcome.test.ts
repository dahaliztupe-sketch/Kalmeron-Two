import { describe, it, expect } from 'vitest';
import {
  parseSseBlocks,
  isTerminalEvent,
  streamOutcome,
  isNonSseResponse,
} from '@/src/lib/chat/stream-outcome';

/**
 * The chat bubble used to leave its thinking state only on a parsed `done`
 * event. A 200 whose body ended without one left the bubble spinning forever
 * on credits already spent. These are the rules that make every ending
 * explicit, and they fail on the old inline parsing, which had no notion of an
 * unfinished stream at all.
 */
describe('chat stream outcome', () => {
  it('treats done and error as the only terminal events', () => {
    expect(isTerminalEvent('done')).toBe(true);
    expect(isTerminalEvent('error')).toBe(true);
    for (const progress of ['phase', 'delta', 'citations', 'suggestions', 'message']) {
      expect(isTerminalEvent(progress), `${progress} must not end the turn`).toBe(false);
    }
  });

  it('parses complete SSE blocks and keeps the partial tail', () => {
    const buffer =
      'event: phase\ndata: {"id":"router"}\n\n' +
      'event: delta\ndata: {"text":"مرحبا"}\n\n' +
      'event: delta\ndata: {"text":" بل';
    const { events, rest } = parseSseBlocks(buffer);
    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({ event: 'phase', data: '{"id":"router"}' });
    expect(events[1].event).toBe('delta');
    expect(rest).toBe('event: delta\ndata: {"text":" بل');
  });

  it('joins multiple data lines of one block', () => {
    const { events } = parseSseBlocks('event: delta\ndata: a\ndata: b\n\n');
    expect(events[0].data).toBe('ab');
  });

  it('drops blocks with no data payload', () => {
    const { events } = parseSseBlocks('event: done\n\n');
    expect(events).toHaveLength(0);
  });

  it('calls a stream that closed without a terminal event incomplete', () => {
    // Exactly the shape prod returned: deltas and then end of body, no done.
    const body =
      'event: phase\ndata: {"id":"router","label":"..."}\n\n' +
      'event: delta\ndata: {"text":"جزء"}\n\n';
    const { events } = parseSseBlocks(body);
    const sawTerminal = events.some((e) => isTerminalEvent(e.event));
    expect(sawTerminal).toBe(false);
    expect(streamOutcome(sawTerminal)).toBe('incomplete');
  });

  it('calls a stream that reached done complete', () => {
    const { events } = parseSseBlocks('event: done\ndata: {"length":3}\n\n');
    const sawTerminal = events.some((e) => isTerminalEvent(e.event));
    expect(streamOutcome(sawTerminal)).toBe('complete');
  });

  it('flags a response that is not an SSE stream', () => {
    expect(isNonSseResponse('application/json')).toBe(true);
    expect(isNonSseResponse(null)).toBe(true);
    expect(isNonSseResponse('text/html; charset=utf-8')).toBe(true);
    expect(isNonSseResponse('text/event-stream; charset=utf-8')).toBe(false);
  });
});
