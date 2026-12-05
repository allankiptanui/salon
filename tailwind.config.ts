import type { Config } from 'tailwindcss';

const c = (v: string) => `rgb(var(--${v}) / <alpha-value>)`;

// Design tokens live in app/globals.css (light + dark). Tailwind only maps names to them.
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: c('bg'), fg: c('fg'), card: c('card'), muted: c('muted'), line: c('line'),
        champagne: c('champagne'), gold: c('gold'),
        brand: c('brand'), 'brand-fg': c('brand-fg'),
        ink: c('ink'), 'ink-fg': c('ink-fg'),
        danger: c('danger'), ok: c('ok')
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'Georgia', 'serif']
      },
      boxShadow: {
        soft: '0 1px 2px rgb(var(--fg) / 0.04), 0 6px 20px rgb(var(--fg) / 0.05)',
        lifted: '0 12px 48px rgb(var(--fg) / 0.22)'
      },
      keyframes: {
        fade: { from: { opacity: '0' }, to: { opacity: '1' } },
        rise: { from: { opacity: '0', transform: 'translateY(10px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        pop: { from: { opacity: '0', transform: 'scale(0.97)' }, to: { opacity: '1', transform: 'scale(1)' } },
        drawer: { from: { transform: 'translateX(-100%)' }, to: { transform: 'translateX(0)' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } }
      },
      animation: {
        fade: 'fade 0.25s ease-out both',
        rise: 'rise 0.5s cubic-bezier(0.2,0.7,0.2,1) both',
        pop: 'pop 0.2s ease-out both',
        drawer: 'drawer 0.25s cubic-bezier(0.2,0.7,0.2,1) both',
        shimmer: 'shimmer 1.4s infinite'
      }
    }
  },
  plugins: []
};
export default config;
