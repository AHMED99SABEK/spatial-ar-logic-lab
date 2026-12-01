// English translation strings for the UI. `ms.ts` must mirror this structure.
export const en = {
  nav: {
    appTitle: "Spatial AR Logic Lab",
    start: "Start learning",
    back: "Back",
    settings: "Settings",
    language: "Language",
  },
  home: {
    heading: "Learn digital logic, hands-on",
    intro:
      "Build a real logic circuit in augmented reality. Drag gates onto a circuit board, test them, and watch the LED respond — using hand gestures or touch.",
    features: {
      ar: "Camera-based AR workspace",
      gestures: "Pinch-and-drag hand gestures",
      fallback: "Always playable with touch or mouse",
      tutor: "Bilingual AI tutor for explanations",
    },
  },
  labSelect: {
    heading: "Choose a laboratory",
    circuitLab: {
      title: "Logic Circuit Lab",
      description: "Build Y = (A AND B) XOR B and test both input combinations.",
      open: "Open lab",
    },
    comingSoon: "More labs are coming soon",
  },
  onboarding: {
    heading: "Before we begin",
    cameraTitle: "1. Camera access",
    cameraBody:
      "The lab uses your camera to place the circuit board in front of you. Your video stays on this device — it is never uploaded.",
    grantCamera: "Enable camera",
    cameraDenied:
      "Camera access was denied. You can still complete the lesson using touch controls on the board.",
    cameraUnavailable:
      "The camera is not available right now (it may be in use by another app). You can continue with touch controls.",
    gesturesTitle: "2. How to interact",
    gesturePinch: "Pinch your thumb and index finger together to grab a gate",
    gestureDrag: "Drag your hand to move the gate toward a highlighted socket",
    gestureRelease: "Release the pinch to drop the gate — it snaps into place",
    fallbackTitle: "No hand tracking? No problem.",
    fallbackBody:
      "Drag gates with your finger or mouse at any time. Hand tracking is optional — the lesson works fully with touch.",
    startLab: "Enter the lab",
    skipTutorial: "Enter with touch only",
  },
  workspace: {
    objectiveLabel: "Objective",
    objectives: {
      "place-and": "Drag the AND gate into the highlighted socket",
      "place-xor": "Now drag the XOR gate into the other socket",
      "run-tests": "Test the circuit: set A=1, B=1, then A=0, B=1",
      complete: "Lesson complete",
    },
    inventory: "Components",
    spawnAnd: "AND gate",
    spawnXor: "XOR gate",
    gateExpression: { and: "A AND B", xor: "A XOR B" },
    gatePlaced: "Placed",
    gateReady: "Ready to place",
    gateLocked: "Place the other gate first",
    reset: "Reset workspace",
    resetConfirmTitle: "Reset the workspace?",
    resetConfirmBody: "All placed gates will be removed and the lesson restarts from step 1.",
    resetConfirm: "Reset",
    cancel: "Cancel",
    buildMode: "Build",
    testMode: "Test",
    testHeading: "Test the circuit",
    testProgress: "{done} of 2 test cases verified",
    input: "Input",
    testPassed:
      "Y = 0 — the LED is off. With A=1, B=1 the AND gate outputs 1, and 1 XOR 1 = 0.",
    testPassed2:
      "Y = 1 — the LED is on! With A=0, B=1 the AND gate outputs 0, and 0 XOR 1 = 1.",
    testWrong:
      "Not one of the guided cases yet. Try A=1 with B=1 first, then A=0 with B=1.",
    completionTitle: "Great work!",
    completionBody:
      "You built Y = (A AND B) XOR B and verified both cases. The XOR of the AND result with B decides the LED.",
    caseBadge1: "Case 1: A=1, B=1 → LED off",
    caseBadge2: "Case 2: A=0, B=1 → LED on",
    completionNext: "What's next? Rebuild the circuit to practise, or head back home.",
    backToHome: "Back to home",
    restart: "Try the lab again",
    tracking: {
      unavailable: "Hand tracking off — use touch",
      initializing: "Starting hand tracking…",
      searching: "Show your hand to the camera",
      tracking: "Hand tracking active",
      lost: "Hand lost — show your hand again",
    },
    camera: {
      idle: "Camera idle",
      requesting: "Requesting camera…",
      active: "Camera active",
      denied: "Camera blocked — touch mode",
      unavailable: "Camera unavailable — touch mode",
      busy: "Camera busy — touch mode",
      interrupted: "Camera interrupted — touch mode",
    },
  },
  tutor: {
    open: "Open AI tutor",
    close: "Close tutor",
    title: "AI Tutor",
    placeholder: "Ask about this circuit…",
    send: "Send",
    intro:
      "Hi! I can explain how this circuit works or why the LED behaves the way it does. What would you like to know?",
    thinking: "Thinking…",
    unavailable:
      "The tutor is unavailable right now. The lesson works fine without it — try again later.",
    hintTitle: "Hint",
    hint:
      "The AND gate outputs 1 only when both inputs are 1. XOR outputs 1 when its two inputs differ.",
  },
  settings: {
    theme: {
      label: "Theme",
      description: "Choose how the app looks: follow your device, or always light or dark.",
      system: "System",
      light: "Light",
      dark: "Dark",
    },
    language: {
      label: "Language",
      description: "Interface language for the whole app.",
    },
    fontSize: {
      label: "Text size",
      description: "Makes all text larger or smaller across the app.",
      small: "Small",
      default: "Default",
      large: "Large",
    },
  },
  states: {
    loading: "Loading…",
    error: "Something went wrong",
    retry: "Try again",
    permissionTitle: "Camera permission needed",
  },
} as const;

// Structural (string-widened) view of the dictionary: ms.ts and the t() hook
// type against this, not against literal string values.
type Widen<T> = {
  [K in keyof T]: T[K] extends string ? string : Widen<T[K]>;
};

export type TranslationKeys = Widen<typeof en>;
