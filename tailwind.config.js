/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          mid: "#66B966",
          dark: "#4E8C49",
          bright: "#73E66B",
          deep: "#1B3A19",
          surface: "#F2F9F1",
          tint: "#E2F3E0",
          gold: "#F7941D",
        },
      },
      fontFamily: {
        sans: ["var(--font-kanit)", "sans-serif"],
        display: ["var(--font-oswald)", "var(--font-kanit)", "sans-serif"],
      },
    },
  },
  plugins: [],
};
