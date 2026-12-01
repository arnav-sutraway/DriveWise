import { describe, expect, it } from 'vitest';
import { answerStyleLabel } from './intents.js';

describe('answerStyleLabel', () => {
  it('uses the name sent by the API, including custom response types', () => {
    expect(answerStyleLabel('comparison', 'Comparison')).toBe('Comparison');
    expect(answerStyleLabel('factual', '  Quick fact ')).toBe('Quick fact');
    expect(answerStyleLabel('custom', 'x'.repeat(80))).toHaveLength(60);
  });

  it('falls back to built-in names for older saved messages without a name', () => {
    expect(answerStyleLabel('factual')).toBe('Quick fact');
    expect(answerStyleLabel('explanation')).toBe('Explanation');
    expect(answerStyleLabel('procedure')).toBe('Step-by-step');
    expect(answerStyleLabel('practice', '')).toBe('Practice');
  });

  it('shows nothing for the default style or unexpected values', () => {
    expect(answerStyleLabel('general', 'General')).toBeNull();
    for (const value of [undefined, null, '', 'toString', 'unknown', 42]) {
      expect(answerStyleLabel(value)).toBeNull();
    }
  });
});
