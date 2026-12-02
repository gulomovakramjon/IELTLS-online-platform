const c = (v) => `rgb(var(--${v}) / <alpha-value>)`;

/** Design tokens synced to the Computer Science Learning Platform Figma palette (#7445FF / #4C34A4 / #FDDD35). */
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
        display: ['Montserrat', 'system-ui', 'sans-serif'],
        body: ['Montserrat', 'system-ui', 'sans-serif'],
      },
      borderRadius: { md: '6px', lg: '12px' },
      boxShadow: {
        card: '0 8px 28px rgb(0 0 0 / .22)',
        glow: '0 10px 30px rgb(76 52 164 / .45)',
      },
    },
  },
};
