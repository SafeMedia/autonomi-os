import { createRoot } from "react-dom/client";
import App from "apps/automusic/App";


const container = document.querySelector("#root");

if (container) createRoot(container).render(<App />);
