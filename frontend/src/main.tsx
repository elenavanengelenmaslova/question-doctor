import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AuthProvider } from "./auth/AuthContext";
import { ThemeWithScares } from "./themes/scares/ScareOverlay";
import "./themes/fonts.css";
import "./styles/app.css";
// Theme files load after the shared layout: same-specificity theme rules win.
import "./themes/containment.css";
import "./themes/mad.css";
import "./themes/pro.css";
// The entry's skins (structure + per-theme sections) override the theme files' generic labels.
import "./entry/entry.css";
// Results (structure + per-theme skins) last, after the theme files and the progress styles.
import "./progress/progress.css";
import "./results/results.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeWithScares>
      <AuthProvider>
        <App />
      </AuthProvider>
    </ThemeWithScares>
  </StrictMode>,
);
