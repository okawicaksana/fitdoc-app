import type { Config } from 'tailwindcss';

// Design direction: "the doctor who lifts."
// A dark, clinical-monitor backdrop (deep blue-charcoal, not pure black) with
// two accents borrowed from a bedside monitor: vital crimson (exertion / RPE /
// heart-rate) and a cool teal (recovery / data / calm). Numbers are set in
// monospace, like a vitals readout, so weight/rep entries read as precise
// clinical data rather than a generic fitness app.
const config: Config = {
  darkMode: 'class',
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        base: {
          950: '#0A0D10', // page background
          900: '#12161A', // card surface
          800: '#1B2126', // elevated surface / inputs
          700: '#2A3238', // borders / dividers
        },
        vital: {
          DEFAULT: '#E5484D', // crimson — exertion, active set, RPE ≥ 9
          soft: '#7A2A2E',
          muted: '#3A2224',
        },
        clinical: {
          DEFAULT: '#2DD4BF', // teal — recovery, rest timer, calm data
          soft: '#0F5F58',
        },
        muscle: {
          push: '#E5484D',
          pull: '#2DD4BF',
          legs: '#F5A623',
          core: '#8B8FA3',
        },
      },
      fontFamily: {
        // These variables are defined by next/font in app/layout.tsx —
        // fonts are self-hosted at build time, no runtime Google Fonts call.
        display: ['var(--font-display)', 'system-ui', 'sans-serif'],
        body: ['var(--font-body)', 'system-ui', 'sans-serif'],
        data: ['var(--font-data)', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        card: '1rem',
      },
    },
  },
  plugins: [],
};

export default config;
