import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import SuperEasy from "../app/page";
import "../app/globals.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SuperEasy />
  </StrictMode>,
);
