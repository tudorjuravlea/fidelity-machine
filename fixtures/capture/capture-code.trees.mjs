// The fixture trees of the capture-code test, one per shape of codebase.
// They are written here as text and planted in a temp folder by the test: a tree of .scss, .less,
// .ts and .js files (and a symlink) cannot ship in this repository, which admits a short list of
// file types and no link. Each file is a list of lines, so line N of the file is item N - 1 of
// the list and an expected line number can be counted by eye.

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export function plant(tree) {
  const dir = mkdtempSync(path.join(tmpdir(), 'capture-code-'));
  for (const [rel, lines] of Object.entries(tree)) {
    mkdirSync(path.join(dir, path.dirname(rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), lines.join('\n') + '\n');
  }
  return dir;
}

export const TREES = {
  // Plain CSS: one family per line, a last declaration with no semicolon, a name no family takes.
  plainCss: {
    'src/tokens.css': [
      '/* tokens */',
      ':root {',
      '  --color-background: #F7F6F3;',
      '  --color-text: #1C1B18;',
      '  --space-4: 16px;',
      '  --radius-control: 8px;',
      '  --shadow-raised: 0 1px 2px rgba(0, 0, 0, 0.06);',
      '  --duration-fast: 150ms;',
      '  --ease-standard: cubic-bezier(0.2, 0, 0, 1);',
      '  --z-overlay: 1000;',
      '  --card-gap: 12px',
      '}',
    ],
  },

  // The same name in a light scope, two dark scopes, a named theme and a component.
  lightDark: {
    'app/theme.css': [
      ':root, :host {',
      '  --background: #ffffff;',
      '  --accent: #0f5132;',
      '}',
      '.dark {',
      '  --background: #101010;',
      '}',
      '[data-theme="dark"] {',
      '  --accent: #7ee2a8;',
      '}',
      '@media (prefers-color-scheme: dark) {',
      '  :root {',
      '    --surface: #1a1a1a;',
      '  }',
      '}',
      'html {',
      '  --surface: #fafafa;',
      '}',
      '[data-theme="ocean"] {',
      '  --accent: #0077b6;',
      '}',
      '.card {',
      '  --accent: #ff0000;',
      '}',
    ],
  },

  // An alias chain three deep, a reference to nothing, one with a fallback, one inside a value.
  aliasChain: {
    'tokens.css': [
      ':root {',
      '  --blue-500: #3b82f6;',
      '  --brand: var(--blue-500);',
      '  --action: var(--brand);',
      '  --color-button: var(--action);',
      '  --color-ghost: var(--missing);',
      '  --color-soft: var(--also-missing, #eeeeee);',
      '  --shadow-focus: 0 0 0 2px var(--brand);',
      '}',
    ],
  },

  aliasCycle: {
    'tokens.css': [
      ':root {',
      '  --a: var(--b);',
      '  --b: var(--c);',
      '  --c: var(--a);',
      '  --color-loop: var(--a);',
      '  --color-fine: #123456;',
      '}',
    ],
  },

  scss: {
    'styles/_variables.scss': [
      '// Brand palette: $color-fake: #000000;',
      '$color-primary: #0f5132;',
      '$color-accent: $color-primary;',
      '$radius-control: 8px !default;',
      '$color-hover: darken($color-primary, 10%);',
      '$breakpoints: (',
      '  md: 768px,',
      '  lg: 1024px',
      ');',
      '$space-2: 4px * 2;',
      '$label: "x: #{$radius-control}";',
      '@mixin tokens {',
      '  --color-from-mixin: #abcdef;',
      '}',
      '.card {',
      '  $local-pad: 12px;',
      '  padding: $local-pad;',
      '}',
      ':root {',
      '  --color-surface: #fafafa;',
      '  --color-brand: #{$color-primary};',
      '}',
    ],
  },

  less: {
    'theme/variables.less': [
      '// @color-fake: #000000;',
      '@color-primary: #0f5132;',
      '@color-link: @color-primary;',
      '@color-hover: darken(@color-primary, 10%);',
      '@radius-control: 6px;',
      '@import (reference) "mixins";',
      '.rounded(@r: 4px) {',
      '  --radius-from-mixin: @r;',
      '}',
      '@media (min-width: 768px) {',
      '  .a { color: red; }',
      '}',
    ],
  },

  tailwind4: {
    'src/app.css': [
      '@import "tailwindcss";',
      '@theme {',
      '  --color-brand-500: oklch(0.62 0.19 255);',
      '  --radius-card: 12px;',
      '  --ease-snappy: cubic-bezier(0.2, 0, 0, 1);',
      '  --font-display: "Satoshi", sans-serif;',
      '  --breakpoint-wide: 90rem;',
      '  --color-*: initial;',
      '}',
      '@layer base {',
      '  :root {',
      '    --background: oklch(1 0 0);',
      '  }',
      '  .dark {',
      '    --background: oklch(0.14 0 0);',
      '  }',
      '}',
      '@theme inline {',
      '  --color-background: var(--background);',
      '}',
    ],
  },

  // Theme configs in JavaScript and TypeScript and nothing else. The first one leaves a file
  // beside itself if anything ever runs it.
  jsConfigOnly: {
    'tailwind.config.js': [
      "require('node:fs').writeFileSync(require('node:path').join(__dirname, 'EXECUTED'), 'yes');",
      "module.exports = { theme: { extend: { colors: { brand: '#0f5132' } } } };",
    ],
    'src/theme.ts': [
      "export const palette = { primary: '#0f5132' };",
    ],
    'src/App.tsx': [
      "import { extendTheme } from '@chakra-ui/react';",
      '',
      "export const system = extendTheme({ colors: { brand: '#0f5132' } });",
    ],
  },

  dtcg: {
    'design/brand.tokens.json': [
      '{',
      '  "color": {',
      '    "$type": "color",',
      '    "light": {',
      '      "background": { "$value": "#F7F6F3" },',
      '      "accent": { "$value": "{palette.green}" }',
      '    },',
      '    "dark": {',
      '      "background": { "$value": "#171613" }',
      '    }',
      '  },',
      '  "palette": {',
      '    "green": { "$value": "#0f5132", "$type": "color" }',
      '  },',
      '  "radius": {',
      '    "control": { "$value": { "value": 8, "unit": "px" }, "$type": "dimension" }',
      '  },',
      '  "spacing": {',
      '    "md": { "$value": "16px" }',
      '  },',
      '  "shadow": {',
      '    "raised": { "$value": { "color": "#000", "offsetX": "0px", "offsetY": "1px", "blur": "2px", "spread": "0px" }, "$type": "shadow" }',
      '  },',
      '  "color-broken": { "$value": "{palette.missing}" }',
      '}',
    ],
  },

  // Text that looks like a declaration and is not one: in a comment, in a string, in a url().
  lookalikes: {
    'main.css': [
      '/* :root { --color-ghost: #000000; } */',
      ':root {',
      '  --color-real: #111111;',
      '  --font-label-family: "Inter; --color-fake: #222222";',
      '  content: "} .x { --color-escape: #333333; }";',
      '  --icon: url(data:image/svg+xml;base64,AAAA--color-inurl:#444444);',
      '}',
      '/* multi',
      '   line --color-ml: #555555;',
      '*/',
      '.after { --color-after: #666666; }',
    ],
  },

  // A declaration under a condition, and one in a nested rule.
  conditions: {
    'main.css': [
      ':root {',
      '  --color-accent: #0f5132;',
      '}',
      '@supports (color: oklch(0 0 0)) {',
      '  :root {',
      '    --color-accent: oklch(0.4 0.1 160);',
      '  }',
      '}',
      '.theme {',
      '  .panel {',
      '    --color-panel: #eeeeee;',
      '  }',
      '}',
      '@media (min-width: 768px) {',
      '  :root {',
      '    --space-gutter: 24px;',
      '  }',
      '}',
    ],
  },

  // Folders the reader does not enter.
  skipped: {
    'src/ok.css': [':root { --color-ok: #00aa00; }'],
    'node_modules/pkg/theme.css': [':root { --color-vendored: #aa0000; }'],
    'dist/app.css': [':root { --color-built: #aa0001; }'],
    'build/app.css': [':root { --color-built-too: #aa0002; }'],
    '.cache/x.css': [':root { --color-cached: #aa0003; }'],
    'public/vendor.min.css': [':root{--color-minified:#aa0004}'],
  },

  // One name, one scope, two values in two files; and one name written twice with one value.
  conflict: {
    'a.css': [':root {', '  --color-bg: #ffffff;', '  --color-same: #abcabc;', '}'],
    'b.css': [':root {', '  --color-bg: #fefefe;', '  --color-same: #abcabc;', '}'],
  },

  // Names that fit a family with a value the lock cannot hold, and names a scheme word eats.
  misfits: {
    'theme.css': [
      ':root {',
      '  --radius-lg: 0.5rem;',
      '  --spacing: 0.25rem;',
      '  --color-primary: 220 90% 56%;',
      '  --color-dark: #000000;',
      '  --radius-ok: 4px;',
      '}',
    ],
    // A value that would close the rule it is written into, in a file where a string may hold it.
    'unsafe.tokens.json': [
      '{',
      '  "color": {',
      '    "inject": { "$value": "rgb(0, 0, 0); } body { display: none; } .x {" }',
      '  }',
      '}',
    ],
  },

  // The tree the round trip is proved on: colours in both schemes and every other family once.
  roundTrip: {
    'tokens.css': [
      ':root {',
      '  --background: #F7F6F3;',
      '  --color-text1: #1C1B18;',
      '  --space-2: 8px;',
      '  --space-4: 16px;',
      '  --radius-control: 8px;',
      '  --font-heading-family: "Helvetica Neue";',
      '  --font-heading-size: 26px;',
      '  --font-heading-weight: 700;',
      '  --font-heading-line-height: 1.2;',
      '  --shadow-raised: 0 1px 2px rgba(0, 0, 0, 0.06);',
      '  --motion-fast: 150ms;',
      '  --motion-ease-standard: cubic-bezier(0.2, 0, 0, 1);',
      '  --opacity-40: 0.4;',
      '  --blur-8: 8px;',
      '  --z-overlay: 1000;',
      '  --breakpoint-md: 768px;',
      '  --radius-lg: 0.5rem;',
      '}',
      '[data-theme="dark"] {',
      '  --background: #171613;',
      '  --color-text1: #F2F1EC;',
      '}',
    ],
  },
};
