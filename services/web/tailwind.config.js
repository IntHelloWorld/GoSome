/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './frontend/js/**/*.{js,jsx,ts,tsx}',
    './modules/*/frontend/js/**/*.{js,jsx,ts,tsx}',
  ],
  prefix: 'tw-',
  darkMode: ['selector', '[data-theme="dark"]'],
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {
      colors: {
        background: 'var(--ui-background)',
        foreground: 'var(--ui-foreground)',
        card: {
          DEFAULT: 'var(--ui-card)',
          foreground: 'var(--ui-card-foreground)',
        },
        primary: {
          DEFAULT: 'var(--ui-primary)',
          foreground: 'var(--ui-primary-foreground)',
          hover: 'var(--ui-primary-hover)',
        },
        secondary: {
          DEFAULT: 'var(--ui-secondary)',
          foreground: 'var(--ui-secondary-foreground)',
          hover: 'var(--ui-secondary-hover)',
        },
        muted: {
          DEFAULT: 'var(--ui-muted)',
          foreground: 'var(--ui-muted-foreground)',
        },
        accent: {
          DEFAULT: 'var(--ui-accent)',
          foreground: 'var(--ui-accent-foreground)',
        },
        destructive: {
          DEFAULT: 'var(--ui-destructive)',
          foreground: 'var(--ui-destructive-foreground)',
          hover: 'var(--ui-destructive-hover)',
          muted: 'var(--ui-destructive-muted)',
        },
        success: {
          DEFAULT: 'var(--ui-success)',
          foreground: 'var(--ui-success-foreground)',
          muted: 'var(--ui-success-muted)',
        },
        border: 'var(--ui-border)',
        input: 'var(--ui-input)',
        ring: 'var(--ui-ring)',
      },
      borderRadius: {
        lg: 'var(--ui-radius)',
        md: 'calc(var(--ui-radius) - 2px)',
        sm: 'calc(var(--ui-radius) - 4px)',
      },
      fontFamily: {
        sans: ['Noto Sans', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
