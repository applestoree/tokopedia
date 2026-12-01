/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        tokopedia: {
          DEFAULT: "#03AC0E",
          dark: "#038C0B",
          light: "#E8F8E9",
          secondary: "#00AA5B"
        }
      }
    }
  },
  plugins: []
};
