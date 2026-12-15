import { describe, it, expect } from 'vitest';
import { USER_FIELD_COLLECTIONS } from '@/src/lib/account/user-data-map';

/**
 * `chat_turns` carries a `userId` on every record: who opened the turn, when, how
 * many characters reached the reader, and what was charged. It was missing from
 * the map the deletion executor and the export both walk, so deleting an account
 * left those records behind until the 30-day retention sweep reached them - while
 * the privacy page says deletion is immediate and names what is kept instead
 * (financial records, the consent ledger, audit logs). A turn record is none of
 * those.
 */
describe('a deleted account takes its turn records with it', () => {
  it('lists chat_turns with the collections keyed by a userId field', () => {
    expect(USER_FIELD_COLLECTIONS).toContain('chat_turns');
  });

  it('keeps turn_costs listed too, so the cost ledger is not dropped', () => {
    expect(USER_FIELD_COLLECTIONS).toContain('turn_costs');
  });
});
