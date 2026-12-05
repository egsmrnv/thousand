import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";

// ##############
// Browser entry point.
// Точка входа браузерного приложения.
// ##############

const root = document.getElementById("root");

if (root === null)
    throw new Error("Application root not found.");

createRoot(root).render(<App />);