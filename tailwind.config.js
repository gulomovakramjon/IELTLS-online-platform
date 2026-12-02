const c = (v) => `rgb(var(--${v}) / <alpha-value>)`;

/** Unified 3-portal design tokens: Plus Jakarta Sans + Inter + JetBrains Mono, Light/Dark/High-Contrast modes, Portal accents (Admin Indigo, Teacher Teal, Student Blue/Amber). */
export default {
  content: ['./index.html', './src/**/*.js'],
  theme: {
    extend: {
      colors: {
        bg: c('bg'),
        surface: c('surface'),
        'surface-deep': c('surface-deep'),
        ink: c('ink'),
        muted: c('muted'),
        line: c('line'),
        primary: c('primary'),
        'primary-hover': c('primary-hover'),
        'primary-soft': c('primary-soft'),
        'on-primary': c('on-primary'),
        accent: c('accent'),
        'accent-ink': c('accent-ink'),
        success: c('success'),
        danger: c('danger'),
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        body: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      borderRadius: { md: '8px', lg: '12px' },
      boxShadow: {
        card: '0 1px 2px rgb(15 23 42 / .05), 0 4px 16px rgb(15 23 42 / .04)',
      },
    },
  },
};
