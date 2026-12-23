import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "1rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        hall: ['"Big Shoulders"', '"Arial Narrow"', '"Roboto Condensed"', '"Helvetica Neue"', "Arial", "sans-serif"],
        voice: ["Besley", "Georgia", '"Times New Roman"', "serif"],
        display: ["var(--font-display)"],
        body: ["var(--font-body)"],
      },
      colors: {
        news: {
          DEFAULT: "hsl(var(--news))",
          2: "hsl(var(--news-2))",
          3: "hsl(var(--news-3))",
        },
        hall: {
          DEFAULT: "hsl(var(--hall))",
          deep: "hsl(var(--hall-deep))",
          tint: "hsl(var(--hall-tint))",
        },
        ink: {
          DEFAULT: "hsl(var(--ink))",
          soft: "hsl(var(--ink-soft))",
        },
        pink: {
          DEFAULT: "hsl(var(--pink))",
          deep: "hsl(var(--pink-deep))",
        },
        foil: "hsl(var(--foil))",
        danger: "hsl(var(--danger))",
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
          glow: "hsl(var(--primary-glow))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        gold: {
          DEFAULT: "hsl(var(--gold))",
          foreground: "hsl(var(--gold-foreground))",
        },
        heart: {
          DEFAULT: "hsl(var(--heart))",
          light: "hsl(var(--heart-light))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      transitionDuration: {
        press: "120ms",
      },
      transitionTimingFunction: {
        press: "cubic-bezier(0.2, 0, 0, 1)",
        sheet: "cubic-bezier(0.32, 0.72, 0, 1)",
        bloom: "cubic-bezier(0.16, 1, 0.3, 1)",
        fall: "cubic-bezier(0.55, 0, 1, 0.45)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "bloom": {
          from: { opacity: "0", transform: "scale(0.2)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
        "sway": {
          "0%, 100%": { transform: "rotate(-2deg)" },
          "50%": { transform: "rotate(2deg)" },
        },
        "streak": {
          from: { clipPath: "inset(0 100% 0 0)" },
          to: { clipPath: "inset(0 0 0 0)" },
        },
        "glint": {
          "0%": { transform: "translateX(-120%) skewX(-18deg)", opacity: "0" },
          "15%": { opacity: "0.9" },
          "100%": { transform: "translateX(220%) skewX(-18deg)", opacity: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 0.2s ease-out both",
        "bloom": "bloom 0.52s cubic-bezier(0.16, 1, 0.3, 1) both",
        "sway": "sway 3.2s ease-in-out infinite",
        "glint": "glint 0.9s ease-out both",
        "streak": "streak 0.45s cubic-bezier(0.2, 0, 0, 1) both",
      },
    },
  },
  plugins: [tailwindcssAnimate],
} satisfies Config;
