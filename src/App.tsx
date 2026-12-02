/**
 * App entry — composes the Member 1 AppShell (theme, i18n, navigation) which
 * mounts Member 2's LabScene inside WorkspaceView, superseding the dev
 * harness (GuidedLabScreen stays in the tree as a reference harness per
 * Q001). The Day 4 hand-input integration (HandInputBridge + camera +
 * tracker) is re-hosted inside WorkspaceView; the harness keeps its own copy.
 */

import { AppShell } from "./app/AppShell";

export function App() {
  return <AppShell />;
}
