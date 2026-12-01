/**
 * App shell — integration lead.
 * Renders the dev harness (GuidedLabScreen) until Member 1's real UI lands;
 * the harness hosts the full Member 2 scene + Day 4 hand-input integration.
 */

import { GuidedLabScreen } from "./components/GuidedLabScreen";

export function App() {
  return (
    <div className="h-[100dvh] w-full overflow-hidden">
      <GuidedLabScreen />
    </div>
  );
}
