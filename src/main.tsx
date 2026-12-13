// @ts-nocheck
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
const el = document.getElementById("root");
if (el) createRoot(el).render(<React.StrictMode><App /></React.StrictMode>);
else document.body.innerHTML = "<h1 style='padding:40px;font-family:sans-serif'>Geen #root gevonden in index.html</h1>";
