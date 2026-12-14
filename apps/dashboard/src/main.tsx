import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./styles.css";

const hash = location.hash.replace(/^#/, "");
if (hash) {
  sessionStorage.setItem("factory-token", hash);
  history.replaceState(null, "", location.pathname);
}

const root = document.getElementById("root");
if (root) createRoot(root).render(<StrictMode><App /></StrictMode>);
