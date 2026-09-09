export const PLAYBACK_SPEEDS = [0.25, 0.5, 0.7, 0.75, 0.85, 1, 1.5, 2];

export const REVERSAL_CATEGORIES = [
  { id: 'complementary', label: 'Complementary (expands the forward)' },
  { id: 'contradictory', label: 'Contradictory' },
  { id: 'internal', label: 'Internal dialogue' },
  { id: 'lead', label: 'Lead (comes before the forward)' },
  { id: 'trailing', label: 'Trailing (follows the forward)' },
  { id: 'unclassified', label: 'Unclassified' },
];

export const REVERSAL_CHECKPOINTS = [
  { id: 'syllables', label: 'Syllable count is clear (no extra smeared sounds)' },
  { id: 'phones', label: 'Vowels and consonants are distinguishable' },
  { id: 'edges', label: 'Word beginnings and endings are distinct' },
  { id: 'spacing', label: 'Words are spaced, not a run-on' },
  { id: 'separation', label: 'Phrase stands apart from surrounding gibberish' },
  { id: 'tone', label: 'Tonal flow and tempo sound like speech' },
  { id: 'grammar', label: 'The phrase is grammatically coherent' },
];

export function validityFromCheckpoints(checkpointIds = []) {
  const n = checkpointIds.length;
  if (n >= 7) return 5;
  if (n >= 5) return 4;
  if (n >= 3) return 3;
  if (n >= 2) return 2;
  if (n >= 1) return 1;
  return 0;
}
