import tailwindcssAnimate from 'tailwindcss-animate';

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      colors: {
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',

        /* Token semantik langsung dari palet target */
        canvas: '#FFFFFF',
        surface: '#F6F9F8',
        mint: {
          tint: '#EDF5F2',
          soft: '#E6F0EC',
        },
        sage: {
          DEFAULT: '#558B7B',
          hover: '#3F7265',
        },
        highlight: {
          DEFAULT: '#F7C948',
          soft: '#FEF6DB',
          foreground: '#6E4D07',
        },
        ink: {
          DEFAULT: '#1E2422',
          secondary: '#596360',
          muted: '#7E8885',
        },
        line: '#E3EAE7',

        /* Penyelarasan skala utilitas eksisting agar konsisten di seluruh fitur */
        teal: {
          50: '#EDF5F2',
          100: '#E6F0EC',
          200: '#CFE1DA',
          300: '#ACCAC0',
          400: '#81AC9F',
          500: '#558B7B',
          600: '#558B7B',
          700: '#3F7265',
          800: '#325B51',
          900: '#27473F',
          950: '#162A25',
        },
        emerald: {
          50: '#EDF5F2',
          100: '#E6F0EC',
          200: '#CBE0D7',
          300: '#A4C7BA',
          400: '#74A694',
          500: '#558B7B',
          600: '#497B6C',
          700: '#3F7265',
          800: '#31584E',
          900: '#25443C',
          950: '#172B26',
        },
        amber: {
          50: '#FEF6DB',
          100: '#FCEBB8',
          200: '#F9DC85',
          300: '#F7C948',
          400: '#F7C948',
          500: '#E0AE25',
          600: '#B5830F',
          700: '#875F08',
          800: '#6E4D07',
          900: '#573D06',
          950: '#382602',
        },
        slate: {
          50: '#F6F9F8',
          100: '#EDF5F2',
          200: '#E3EAE7',
          300: '#D1DCD8',
          400: '#9EA8A5',
          500: '#7E8885',
          600: '#596360',
          700: '#3D4643',
          800: '#2B3230',
          900: '#1E2422',
          950: '#111614',
        },
      },
    },
  },
  plugins: [tailwindcssAnimate],
};
