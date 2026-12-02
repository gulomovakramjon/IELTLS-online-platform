// tailwind.neumorphism.preset.js
export default {
  theme: {
    extend: {
      fontFamily: {
        display: ['Oswald', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        body: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      colors: {
        bp: {
          canvas: 'var(--bp-canvas)',
          surface: 'var(--bp-surface)',
          pressed: 'var(--bp-surface-pressed)',
          ink: 'var(--bp-ink-primary)',
          muted: 'var(--bp-ink-secondary)',
          subtle: 'var(--bp-ink-muted)',
          lime: '#84cc16',
          emerald: '#22c55e',
          teacher: '#0d9488',
          admin: '#4f46e5',
        },
      },
      borderRadius: {
        neu: '22px',
        'neu-lg': '28px',
      },
      boxShadow: {
        'neu-raised': '9px 9px 18px var(--bp-shadow-dark), -9px -9px 18px var(--bp-shadow-light)',
        'neu-sm': '5px 5px 10px var(--bp-shadow-dark), -5px -5px 10px var(--bp-shadow-light)',
        'neu-pressed': 'inset 4px 4px 8px var(--bp-shadow-dark), inset -4px -4px 8px var(--bp-shadow-light)',
        'neu-inset': 'inset 5px 5px 10px var(--bp-shadow-dark), inset -5px -5px 10px var(--bp-shadow-light)',
      },
    },
  },
};
