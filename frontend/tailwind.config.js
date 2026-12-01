/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#050505",
        glass: "#0D0D0F",
        chrome: "#E8ECF2",
        line: "rgba(220,225,235,0.14)",
        // per-track accent pair, set at runtime by lib/fx.js (applyAccent)
        accent: "rgb(var(--accent) / <alpha-value>)",
        accent2: "rgb(var(--accent2) / <alpha-value>)",
      },
      fontFamily: {
        display: ["Cinzel", "serif"],
        blackletter: ["Pirata One", "Cinzel", "serif"],
        sans: ["Syne", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "monospace"],
      },
      animation: {
        "spin-slow": "spin 14s linear infinite",
        "spin-rev": "spin 9s linear infinite reverse",
        vinyl: "spin 7s linear infinite",
      },
    },
  },
  plugins: [],
};
