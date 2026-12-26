import type { Config } from 'tailwindcss';

/**
 * Colors are CSS variables from src/styles/globals.css, so switching theme never
 * needs a rebuild. color-mix makes opacity modifiers such as `bg-primary/10` work:
 * Tailwind cannot add alpha to a plain `var()` and silently drops those classes.
 */
const token = (name: string) =>
  `color-mix(in srgb, var(--color-${name}) calc(<alpha-value> * 100%), transparent)`;

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        background: token('background'),
        foreground: token('foreground'),
        card: token('card'),
        'card-foreground': token('card-foreground'),
        primary: token('primary'),
        'primary-foreground': token('primary-foreground'),
        muted: token('muted'),
        'muted-foreground': token('muted-foreground'),
        border: token('border'),
        'input-border': token('input-border'),
        accent: token('accent'),
        'accent-foreground': token('accent-foreground'),
        danger: token('danger'),
        'danger-surface': token('danger-surface'),
        success: token('success'),
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
