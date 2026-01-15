import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ArbApp } from "./ArbApp";
import "./styles.css";

createRoot(document.body).render(
  <StrictMode>
    <ArbApp />
  </StrictMode>
);
