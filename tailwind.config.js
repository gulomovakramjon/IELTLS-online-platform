const c = (v) => `rgb(var(--${v}) / <alpha-value>)`;

/** Every color is a CSS variable (see src/style.css) so light and dark share one set of names. */
export default {
  content: ['./index.html', './src/**/*.js'],
  theme: {
    extend: {
      colors: {
        bg: c('bg'), surface: c('surface'), ink: c('ink'), muted: c('muted'), line: c('line'),
        primary: c('primary'), 'primary-hover': c('primary-hover'), 'primary-soft': c('primary-soft'),
        'on-primary': c('on-primary'), accent: c('accent'), 'accent-ink': c('accent-ink'),
        success: c('success'), danger: c('danger'),
      },
      fontFamily: {
        display: ['Fraunces', 'Georgia', 'serif'],
        body: ['Inter', 'system-ui', 'sans-serif'],
      },
      borderRadius: { md: '8px', lg: '12px' },
      boxShadow: { card: '0 1px 2px rgb(0 0 0 / .06), 0 4px 16px rgb(0 0 0 / .06)' },
    },
  },
};
