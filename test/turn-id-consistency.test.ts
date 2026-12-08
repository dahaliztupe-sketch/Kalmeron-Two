import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

/**
 * معرّف الدور الواحد: وثيقة `chat_turns` ووثيقة `turn_costs` تُزاوجان بمعرّف
 * الوثيقة نفسه في المغسلة والتسوية. فتح إحداهما بمعرّف والأخرى بغيره يترك صفاً
 * مفتوحاً لا تُغلقه تسوية، وسطر تكلفة لا يجد دوره.
 *
 * المعرّفان يفترقان فعلاً حين تُسقَط ترويسة `X-Request-ID` ويبقى معرّف الجسم -
 * وهذا مسجّل في هذا المستودع من الإنتاج (2026-12-08).
 */
describe('one turn id keys the turn record and the cost ledger', () => {
  const routes = ['app/api/chat/route.ts', 'app/api/chat/stream/route.ts'];

  for (const file of routes) {
    const source = fs.readFileSync(file, 'utf8');

    it(`${file}: never writes the ledger under a second id`, () => {
      expect(source).not.toMatch(/settleTurnCost\(requestId/);
      expect(source).not.toMatch(/snapshotTurnCost\(requestId/);
      expect(source).not.toMatch(/turnId:\s*requestId/);
    });

    it(`${file}: registers the turn under the id it settles`, () => {
      expect(source).toMatch(/openTurn\(turnId/);
      expect(source).toMatch(/settleTurnRecord\(turnId/);
      expect(source).toMatch(/settleTurnCost\(turnId/);
    });
  }
});
