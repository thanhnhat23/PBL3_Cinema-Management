import { heroui } from "@heroui/react";

export default heroui({
  layout: {
    radius: {
      small: "4px",
      medium: "6px",
      large: "8px",
    },
  },
  themes: {
    light: {
      colors: {
        background: "#fafafa",
        foreground: "#09090b",
        primary: {
          DEFAULT: "#d97706",
          foreground: "#ffffff",
        },
        secondary: {
          DEFAULT: "#27272a",
          foreground: "#fafafa",
        },
        warning: {
          DEFAULT: "#d97706",
          foreground: "#ffffff",
        },
        success: {
          DEFAULT: "#059669",
          foreground: "#ffffff",
        },
        danger: {
          DEFAULT: "#e11d48",
          foreground: "#ffffff",
        },
      },
    },
    dark: {
      colors: {
        background: "#09090b",
        foreground: "#fafafa",
        primary: {
          DEFAULT: "#f59e0b",
          foreground: "#09090b",
        },
        secondary: {
          DEFAULT: "#27272a",
          foreground: "#fafafa",
        },
        warning: {
          DEFAULT: "#f59e0b",
          foreground: "#09090b",
        },
        success: {
          DEFAULT: "#10b981",
          foreground: "#09090b",
        },
        danger: {
          DEFAULT: "#f43f5e",
          foreground: "#ffffff",
        },
      },
    },
  },
});
