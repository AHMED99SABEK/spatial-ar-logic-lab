/**
 * App entry — composes the Member 1 AppShell (theme, i18n, navigation) which
 * mounts Member 2's LabScene inside WorkspaceView, superseding the dev
 * harness (GuidedLabScreen stays in the tree as a reference harness per
 * Q001; Member 2's Day 4 hand-input integration inside it is preserved and
 * will be re-hosted by WorkspaceView at the next integration checkpoint).
 */

import { AppShell } from "./app/AppShell";

export function App() {
  return <AppShell />;
}
