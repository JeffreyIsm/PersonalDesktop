import { createRoot } from "react-dom/client";
import "@/shared/styles/index.css";
import { OverlayApp } from "@/features/mascots/overlay/OverlayApp";

createRoot(document.getElementById("root")!).render(<OverlayApp />);
