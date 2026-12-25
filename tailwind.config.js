import neumorphismPreset from './tailwind.neumorphism.preset.js';

const c = (v) => `rgb(var(--${v}) / <alpha-value>)`;

export default {
  presets: [neumorphismPreset],
  content: ['./index.html', './src/**/*.{js,ts,tsx}'],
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
    },
  },
};
