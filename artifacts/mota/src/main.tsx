import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { setBaseUrl } from "@workspace/api-client-react";
import { scheduleCacheCleanup } from "./lib/cache-cleanup";

const apiUrl = import.meta.env.VITE_API_URL as string | undefined;
if (apiUrl) setBaseUrl(apiUrl);

scheduleCacheCleanup();

createRoot(document.getElementById("root")!).render(<App />);
