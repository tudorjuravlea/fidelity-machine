// The colours the screen's components read from script. Every value is meant to be a token.
export type Theme = Record<'accent' | 'ink', string>;

export const theme: Theme = {
  accent: 'var(--accent)',
  ink: '#0e5a36',
};
