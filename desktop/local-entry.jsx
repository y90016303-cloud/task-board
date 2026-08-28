import React from "react";
import { createRoot } from "react-dom/client";
import Home from "../src/app/page.tsx";

if (new URLSearchParams(window.location.search).has("widget")) {
  document.documentElement.classList.add("nebula-widget-boot");
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Home />
  </React.StrictMode>,
);
