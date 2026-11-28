import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./studio/App.tsx";
import "./studio/styles.css";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
