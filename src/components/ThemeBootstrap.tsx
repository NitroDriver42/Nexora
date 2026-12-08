"use client";

import { useEffect } from "react";

export default function ThemeBootstrap() {
  useEffect(() => {
    const skin = localStorage.getItem("skin");
    const theme = localStorage.getItem("theme");
    document.documentElement.setAttribute("data-skin", skin === "console" ? "console" : "aero");
    document.documentElement.classList.toggle(
      "dark",
      theme === "dark" || (theme !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches),
    );
  }, []);
  return null;
}
