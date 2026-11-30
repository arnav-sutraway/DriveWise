// Labels for the response type the backend used to choose its prompt (story 8).
// The API sends the name ("intent_label"), which also covers custom types added in the
// Developer Portal; these built-in names are the fallback for older saved history.
const INTENT_LABELS = {
  factual: 'Quick fact',
  explanation: 'Explanation',
  procedure: 'Step-by-step',
  practice: 'Practice',
};

const MAX_LABEL_LENGTH = 60;

/** Label for a coach message's response type, or null when there is nothing to show. */
export function answerStyleLabel(intent, label) {
  // "general" is the default, all-purpose style, so it gets no label.
  if (typeof intent !== 'string' || !intent || intent === 'general') return null;
  if (typeof label === 'string' && label.trim()) return label.trim().slice(0, MAX_LABEL_LENGTH);
  return Object.hasOwn(INTENT_LABELS, intent) ? INTENT_LABELS[intent] : null;
}
