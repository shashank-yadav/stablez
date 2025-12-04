import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./pages/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      borderRadius: {
        xl: "1rem",
        "2xl": "1.5rem",
      },
      colors: {
        background: "hsl(0 0% 2%)",
        foreground: "hsl(0 0% 98%)",
      },
    },
  },
  plugins: [],
} satisfies Config;
