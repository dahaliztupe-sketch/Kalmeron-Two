import { describe, it, expect } from 'vitest';

// Throwaway: proves the CI failure path names the test that failed. Deleted
// from the branch before it is merged.
describe('ci failure probe', () => {
  it('names this test when it fails', () => {
    expect(1).toBe(2);
  });
});
