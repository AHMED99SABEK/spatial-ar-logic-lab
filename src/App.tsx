/**
 * App entry — composes the Member 1 AppShell (theme, i18n, navigation).
 * Scope per the consolidated SDD §1.3 (D019): one guided Digital Logic
 * Lab experience; no accounts/auth (the auth stack from D011–D017 was
 * removed as out-of-MVP).
 */

import { AppShell } from "./app/AppShell";

export function App() {
  return <AppShell />;
}
