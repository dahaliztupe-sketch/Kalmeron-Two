import { describe, it, expect, vi } from 'vitest';
import { chunkText } from '@/src/lib/rag/user-rag';

/**
 * مستند 10MB يُنتج نحو 15 ألف قطعة، أي 157 نداء تضمين في رفع واحد، والحصة
 * اليومية للمشروع نحو 500. السقف يحمي الحصة قبل أن يبدأ أي تضمين.
 */
describe('chunkText bounds', () => {
  it('chunks a document into 800-character pieces with overlap', () => {
    const pieces = chunkText('a'.repeat(2_000));
    expect(pieces[0].length).toBe(800);
    expect(pieces.length).toBeGreaterThan(1);
  });

  it('answers no pieces for whitespace only', () => {
    expect(chunkText('   \n\t ')).toEqual([]);
  });

  it('a 400k-character document stays under the chunk ceiling', () => {
    // 400_000 / 680 ≈ 588 pieces, under MAX_CHUNKS_PER_DOCUMENT (700).
    expect(chunkText('a'.repeat(400_000)).length).toBeLessThanOrEqual(700);
  });

  it('a 10MB document would have crossed it', () => {
    expect(chunkText('a'.repeat(10 * 1024 * 1024)).length).toBeGreaterThan(700);
  });
});
