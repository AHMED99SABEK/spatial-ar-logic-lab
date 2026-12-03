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
    brand: "Spatial AR Logic Lab",
    productName: "Spatial AR Logic Lab",
    tagline: "Explore. Build. Understand.",
    taglineDescription:
      "Experience digital logic through interactive 3D environments, natural gestures and intelligent guidance.",
    heading: "Learn digital logic, hands-on",
    intro:
      "Build a real logic circuit in augmented reality. Drag gates onto a circuit board, test them, and watch the LED respond — using hand gestures or touch.",
    startLab: "Start Lab",
    tutorial: "Tutorial",
    settingsAction: "Settings",
    languageAria: "Switch language (English / Bahasa Melayu)",
  },
  labSelect: {
    heading: "Choose Your Laboratory",
    comingSoon: "More laboratories coming soon",
    circuitLab: {
      previewLabel: "Circuit preview",
      title: "Digital Logic Lab",
      description:
        "Build Y = (A AND B) XOR B in a camera-overlay 3D workspace, then test the guided input combinations.",
      enter: "Enter Laboratory",
    },
    tags: {
      interaction: "3D Interaction",
      tutor: "AI Tutor",
      tracking: "Hand Tracking",
    },
  },
  cameraSetup: {
    heading: "Camera & Tracking Setup",
    subheading: "Get ready for spatial interaction",
    previewLabel: "Camera preview",
    previewHint: "Camera preview will appear here",
    previewUnavailable: "Camera unavailable — touch controls keep the lesson playable",
    overlayTracking: "Tracking active",
    overlayWaiting: "Waiting for hand…",
    permissionExplanation:
      "Your camera allows Spatial AR Logic Lab to detect your hand movements and interact with virtual logic gates.",
    enableCamera: "Enable Camera",
    checking: "Requesting camera and starting hand tracking…",
    retry: "Retry camera setup",
    readiness: {
      heading: "Tracking readiness",
      permission: "Camera permission",
      camera: "Camera availability",
      tracking: "Hand tracking",
      ready: "Ready",
      checking: "Checking",
      waiting: "Waiting",
      unavailable: "Unavailable",
    },
    continue: "Continue",
    continueTouch: "Continue with touch controls",
    errors: {
      cameraUnavailable:
        "The camera is unavailable or was denied. Hand tracking needs camera access, but the lesson stays fully playable with touch.",
    },
  },
  tutorial: {
    heading: "Gesture Tutorial",
    subheading: "Learn the three interactions",
    intro:
      "You can interact with virtual logic gates using hand movements — or touch at any time.",
    touchNote: "The lesson works fully with touch controls too.",
    stepLabel: "Step {current} of {total}",
    previous: "Previous",
    next: "Next",
    finish: "Finish tutorial",
    repeat: "Repeat",
    liveTracking: "Live tracking",
    trackingOff: "Hand tracking off — advance with Next, or use touch in the lab",
    recognized: "Recognized",
    completeTitle: "Tutorial complete!",
    completeBody:
      "You know the pinch, drag and release gestures. They work the same way on the real logic gates.",
    continueToLab: "Continue to Lab",
    reviewGestures: "Review gestures",
    steps: {
      pinch: {
        title: "Pinch to grab",
        description: "Pinch your thumb and index finger together over a gate to grab it.",
        expected: "Expected: the gate follows your pinch while held.",
        tryIt: "Try it: pinch anywhere with tracking live.",
        illustrationLabel: "Illustration: thumb and index finger pinching together",
      },
      drag: {
        title: "Drag to move",
        description: "Move your hand while pinched to drag the gate toward a highlighted socket.",
        expected: "Expected: the gate tracks your hand's position.",
        tryIt: "Try it: move your hand while pinching.",
        illustrationLabel: "Illustration: pinched hand moving with a motion arrow",
      },
      release: {
        title: "Release to place",
        description: "Open the pinch to drop the gate — it snaps into a compatible socket.",
        expected: "Expected: the gate settles into the socket or returns to the tray.",
        tryIt: "Try it: release a pinch after moving.",
        illustrationLabel: "Illustration: open hand dropping a gate into a socket",
      },
    },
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
  intro: {
    heading: "What you'll learn",
    gatesTitle: "A logic gate decides",
    gatesBody:
      "A gate is a tiny decision machine. Give it two inputs and it produces one output, following a fixed rule.",
    andNote: "1 only if both inputs are 1",
    xorNote: "1 when the two inputs differ",
    circuitTitle: "The circuit you'll build",
    circuitBody:
      "Two gates work together: the AND gate combines A and B into G1, then the XOR gate combines G1 with B to produce Y.",
    outcomeTitle: "What you'll achieve",
    outcomeBody:
      "You'll place both gates in the AR lab, then test the circuit with the guided cases and explore what the inputs do. The LED shows the circuit's real output.",
    continue: "Continue",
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
    levelHigh: "HIGH",
    levelLow: "LOW",
    objectiveStepShort: "Step {current} of {total}",
    sheet: {
      expand: "Expand panel",
      collapse: "Collapse panel",
    },
    handTrackingOn: "Enable hand tracking",
    handTrackingOff: "Disable hand tracking",
    testHeading: "Test the circuit",
    testProgress: "{done} of 2 test cases verified",
    input: "Input",
    exploreTitle: "Try the inputs",
    exploreBody: "Flip A and B to see how the target circuit would respond. The real LED becomes active once both gates are placed.",
    explorePreview: "Preview of the target circuit — not your circuit yet",
    circuitReady: "Circuit ready — test it below",
    circuitIncomplete: "Circuit incomplete — place both gates first",
    invalidPlacement: "That gate didn't fit there. Try the highlighted socket.",
    cancelledPlacement: "Gate returned to the tray. Drag it onto a socket to place it.",
    objectiveDoneAnd: "AND gate locked in — objective 1 complete.",
    objectiveDoneXor: "XOR gate locked in — circuit assembled. Test mode unlocked.",
    testDone1: "Test 1 complete: A=1, B=1 → Y=0, LED off.",
    testDone2: "Test 2 complete: A=0, B=1 → Y=1, LED on. Lesson finished!",
    trackingLostBanner: "Hand tracking paused — keep your hand visible, or continue with touch.",
    cameraInterruptedBanner: "Camera interrupted — the lesson continues with touch controls.",
    exitConfirmTitle: "Leave the lesson?",
    exitConfirmBody: "Your lesson progress resets when you leave. You can restart the lab anytime.",
    exitStay: "Stay",
    exitLeave: "Leave",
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
    guidedNote:
      "These two cases are guided checkpoints — there are four possible input combinations in total. Try them all!",
    truthTableTitle: "All four combinations",
    truthTableHeaderA: "A",
    truthTableHeaderB: "B",
    truthTableHeaderY: "Y",
    completionNext: "What's next? Rebuild the circuit to practise, or head back home.",
    backToHome: "Back to home",
    restart: "Try the lab again",
    completion: {
      objectives: "Objectives completed",
      objectivesValue: "{done} of {total}",
      placementAttempts: "Placement attempts",
      correctPlacements: "Correct placements",
      placementAccuracy: "Placement accuracy",
      accuracyValue: "{value}% ({correct} of {attempts} attempts)",
      testsCompleted: "Required tests completed",
      testsValue: "{done} of {total}",
      duration: "Session duration",
      summary:
        "You learned: AND outputs 1 only when both inputs are 1; XOR outputs 1 when its two inputs differ; the final output is (A AND B) XOR B.",
    },
    reviewCircuit: "Review circuit",
    askAiReview: "Ask AI to review",
    returnToLabs: "Return to laboratories",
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
    retry: "Retry",
    badge: "ILMU Tutor",
    suggest: {
      state: "Why is the output what it is?",
      step: "Help with my current step",
      andGate: "What does the AND gate do?",
      placement: "Where should this gate go?",
    },
    localFallbackNote: "Live AI unavailable — local explanation.",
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
