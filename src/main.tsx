import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./index.css";

// Q015 prototype entry: ?xr=surface mounts the isolated WebXR surface-
// placement prototype instead of the app. No impact on normal routes; no
// shared UI is modified (the prototype is fully self-contained).
const isXrPrototype =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("xr") === "surface";

const root = createRoot(document.getElementById("root")!);
if (isXrPrototype) {
  void import("./xr/XrSurfaceDemo").then(({ XrSurfaceDemo }) => {
    root.render(
      <StrictMode>
        <XrSurfaceDemo />
      </StrictMode>
    );
  });
} else {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
