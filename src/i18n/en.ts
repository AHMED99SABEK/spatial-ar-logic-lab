// English translation strings for the UI. `ms.ts` must mirror this structure.
export const en = {
  welcome: {
    brand: "Spatial AR Logic Lab",
    nav: {
      explore: "Explore",
      howItWorks: "How it works",
      about: "About",
    },
    signIn: "Sign in",
    getStarted: "Get started",
    eyebrow: "Spatial computing • Interactive learning",
    headline: {
      line1: "Think in space.",
      line2a: "Build ",
      line2b: "beyond",
      line3: "the screen.",
    },
    description:
      "Explore spatial ideas, interact with intelligent\n3D environments, and turn complex concepts\ninto experiences you can understand.",
    exploreExperience: "Explore the experience",
    trustLine: "A new way to explore spatial logic.",
    labels: {
      space: "3D space",
      interaction: "Interaction",
      logic: "Logic",
    },
    features: {
      explore3d: "Explore in 3D",
      spatialLogic: "Understand spatial logic",
      interaction: "Learn by interaction",
    },
    discover: "Discover what's possible",
    discoverAria: "Back to top",
  },
  signup: {
    backToWelcome: "Spatial AR Logic Lab — back to welcome page",
    heading: "Create your account",
    description:
      "Join Spatial AR Logic Lab and start exploring spatial learning in 3D and AR.",
    features: {
      explore3d: "Explore in 3D",
      interactive: "Learn Interactively",
      spatialLogic: "Build Spatial Logic",
    },
    card: {
      heading: "Create an account",
      description: "Get started with your Spatial AR Logic Lab account.",
    },
    fields: {
      fullName: "Full Name",
      email: "Email Address",
      password: "Password",
      confirm: "Confirm Password",
    },
    placeholders: {
      fullName: "Enter your full name",
      email: "Enter your email",
      password: "Create a password",
      confirm: "Confirm your password",
    },
    req: {
      length: "At least 8 characters",
      uppercase: "One uppercase letter",
      number: "One number",
    },
    showPassword: "Show password",
    hidePassword: "Hide password",
    submit: "Create account",
    goToSignIn: "Sign in instead",
    hasAccount: "Already have an account?",
    signIn: "Sign in",
    errors: {
      required: "This field is required.",
      invalidEmail: "Enter a valid email address.",
      mismatch: "Passwords do not match.",
      emailExists: "An account with this email already exists.",
      serverValidation: "The server rejected some fields — please check your entries and try again.",
      serverNetwork: "Could not reach the registration service. Check your connection and try again.",
    },
  },
  verify: {
    heading: "Verify your email",
    description:
      "We've sent a verification link to your email.\nCheck your inbox and click the link to\nactivate your account.",
    features: {
      secure: "Secure Account",
      identity: "Verify Identity",
      start: "Start Learning",
    },
    card: {
      heading: "Check your email",
      subheading: "We've sent a verification link to",
    },
    emailUnknown: "No email recorded — start from the Create Account page",
    steps: {
      1: "Open your email inbox.",
      2: "Find the message from Spatial AR Logic Lab.",
      3: "Click \"Verify Email\" to activate your account.",
    },
    openEmail: "Open My Email",
    resendPrompt: "Didn't receive the email?",
    resendIn: "Resend email ({s}s)",
    resending: "Resending…",
    resend: "Resend email",
    resendUnavailable:
      "Email delivery is not available yet — this project has no authentication service, so no email was sent.",
    backToSignup: "Back to Sign up",
    demoViewSuccess: "Demo: preview the verification-success page",
  },
  verified: {
    heading: "Email verified!",
    description:
      "Your email has been successfully verified.\nYour account is now active and ready to use.",
    features: {
      accountActive: "Account Active",
      emailVerified: "Email Verified",
      continueSetup: "Continue Setup",
    },
    card: {
      heading: "Verification successful!",
      description:
        "Your email has been verified and your account\nis now active.",
    },
    badge: "Verified",
    notice:
      "Demo state: no authentication backend exists in this project, so this success is not confirmed by any server and no account was created.",
    progress: {
      account: "Account created",
      email: "Email verified",
      profile: "Complete your profile",
      claimed: "Claimed — not backend-confirmed",
      pending: "Pending",
    },
    completeProfile: "Complete My Profile",
    profileUnavailable:
      "Profile completion is not available yet — this app has no profile step and no account was created.",
    goToDashboard: "Go to Dashboard",
    dashboardUnavailable:
      "No dashboard exists in this app yet — the lab is the main screen.",
  },
  signin: {
    heading: "Welcome back",
    invalidEmail: "Enter a valid email address.",
    description:
      "Sign in to continue your spatial learning journey where you left off.",
    card: {
      heading: "Sign in",
      description: "Sign in to your Spatial AR Logic Lab account.",
    },
    submit: "Sign in",
    noAccount: "Don't have an account?",
    devDefaultHint:
      "Development build: sign-in is verified by the app's authentication API. A seeded development administrator is available — email admin@email.com, password admin123123 (rotate before production).",
    errors: {
      required: "Enter your email and password.",
      invalid: "Invalid email or password.",
      invalidEmail: "Enter a valid email address.",
      network: "Could not reach the sign-in service. Check your connection and try again.",
    },
  },
  login: {
    heading: "Welcome Back!",
    description:
      "Sign in to continue exploring spatial environments, learning, and creating with Spatial AR Logic Lab.",
    card: {
      description: "Sign in to your account to continue.",
    },
    placeholders: {
      email: "Enter your email address",
      password: "Enter your password",
    },
    remember: "Remember me",
    forgot: "Forgot password?",
    forgotUnavailable:
      "Password recovery is not available yet — this app has no authentication service to send a reset email.",
    noAccount: "Don't have an account?",
    createAccount: "Create Account",
    features: {
      explore: "Explore in 3D",
      logic: "Understand Spatial Logic",
      interaction: "Learn by Interaction",
    },
  },
  journey: {
    step: {
      aria: "Account onboarding progress",
      account: "Account Created",
      email: "Email Verified",
      profile: "Complete Profile",
      started: "Get Started",
    },
  },
  profile: {
    heading: "Complete\nyour profile",
    description:
      "Tell us a bit about yourself to personalize\nyour learning experience in spatial, 3D, and AR.",
    features: {
      personalize: "Personalize\nYour Experience",
      relevant: "Get Relevant\nContent",
      unlock: "Unlock\nAll Features",
    },
    info: {
      heading: "Profile Information",
      description: "This information helps us customize your experience.",
    },
    fields: {
      fullName: "Full Name",
      matric: "Matric / Student ID (Optional)",
      role: "Role",
      institution: "Institution",
      programme: "Programme / Field",
      year: "Year / Level",
      level: "Experience Level",
    },
    placeholders: {
      fullName: "Enter your full name",
      matric: "e.g., A24MJ4015",
    },
    roles: {
      student: "Student",
      educator: "Educator",
      researcher: "Researcher",
      professional: "Professional",
      other: "Other",
    },
    institutions: {
      utm: "Universiti Teknologi Malaysia (UTM)",
      other: "Other",
    },
    programmes: {
      software: "Software Engineering",
      computer: "Computer Science",
      electrical: "Electrical Engineering",
      other: "Other",
    },
    years: {
      year: "Year {y}",
    },
    levels: {
      1: "Beginner",
      2: "Intermediate",
      3: "Advanced",
      4: "Expert",
    },
    interests: {
      heading: "Interests (Select at least one)",
      more: "+ More",
      spatial: "Spatial Computing",
      ar: "Augmented Reality (AR)",
      "3d": "3D Modeling",
      ai: "Artificial Intelligence",
      algorithms: "Algorithms",
      sysdesign: "System Design",
      cv: "Computer Vision",
      robotics: "Robotics",
      se: "Software Engineering",
      math: "Mathematics",
      physics: "Physics",
      gamedev: "Game Development",
      ml: "Machine Learning",
      hci: "Human-Computer Interaction",
    },
    avatar: {
      upload: "Upload photo",
      replace: "Replace",
      remove: "Remove",
      hint: "JPG, PNG or WebP, up to 2MB. Preview only — nothing is uploaded (no backend).",
      alt: "Profile photo preview",
      type: "Unsupported file type — use JPG, PNG or WebP.",
      size: "File is too large — maximum 2MB.",
    },
    continue: "Continue to Get Started",
    skip: "Skip for Now",
    saved: "Profile saved.",
    saveError: "Could not save your profile. Please try again.",
    loadError: "Could not load your saved profile — you can still fill the form and save.",
    errors: {
      required: "This field is required.",
      interest: "Select at least one interest.",
    },
  },
  started: {
    badge: "Onboarding 4 of 4",
    heading: "Get Started\nwith Spatial AR",
    description:
      "A quick tour to help you explore, create,\nand learn in spatial, 3D, and AR environments.",
    features: {
      explore: "Explore",
      create: "Create",
      learn: "Learn",
    },
    discover: {
      heading: "Discover what you can do",
      description: "Explore the key features of Spatial AR Logic Lab.",
    },
    slides: {
      explore3d: {
        title: "Explore in 3D",
        description: "Interact with immersive\n3D spaces and models.",
      },
      ar: {
        title: "Experience AR",
        description: "Bring ideas to life\nin your real world.",
      },
      learn: {
        title: "Learn & Create",
        description: "Build, experiment, and\nlearn at your own pace.",
      },
    },
    carousel: {
      aria: "Feature slides",
      prev: "Previous feature",
      next: "Next feature",
    },
    goToDashboard: "Go to Dashboard",
    tourUnavailable:
      "A guided quick tour is not available yet — no tour exists in this build. The lab's built-in tutorial covers the gestures.",
  },
  dash: {
    nav: {
      aria: "Main navigation",
      dashboard: "Dashboard",
      labs: "Laboratories",
      workspace: "3D Workspace",
      resources: "Learning Resources",
      projects: "My Projects",
    },
    soon: "Soon",
    demoAccount: "Demo account",
    roleAdmin: "Administrator",
    adminScope: "Administrator access — demo scope (no admin backend exists)",
    signOut: "Sign Out",
    account: "Account menu",
    help: "Help",
    searchUnavailable: "Search coming soon — no searchable content yet",
    notifications: {
      aria: "Notifications",
    },
    welcome: "Welcome back, {name}!",
    welcomeDescription: "Continue exploring, learning, and building in Spatial AR Logic Lab.",
    hero: {
      heading: "Continue Your Spatial Journey",
      description:
        "Explore interactive environments and continue developing your spatial understanding.",
      cta: "Continue Exploring",
    },
    quick: {
      heading: "Explore Your Workspace",
      description: "Access your main learning and exploration tools.",
      planned: "Coming soon",
      labs: {
        title: "Laboratories",
        description: "Explore available spatial learning environments.",
        cta: "Explore Laboratories",
      },
      workspace: {
        title: "3D Workspace",
        description: "Interact with supported 3D objects and spatial models.",
        cta: "Open Workspace",
      },
      resources: {
        title: "Learning Resources",
        description: "Discover lessons, concepts, and learning materials.",
      },
      projects: {
        title: "My Projects",
        description: "Access and manage your saved projects and experiments.",
      },
    },
    labs: {
      heading: "Featured Laboratories",
    },
    onboardingDone: "Onboarding complete",
    profileReminder: {
      heading: "Complete your profile",
      body: "Add the remaining information to personalize your experience.",
      cta: "Complete Profile",
    },
    progress: {
      heading: "Your Learning Progress",
      empty: "Start your first laboratory to begin tracking your progress.",
    },
    activity: {
      heading: "Recent Activity",
      empty: "No recent activity yet. Start exploring Spatial AR Logic Lab to see your activities here.",
    },
  },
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
    heading: "Choose a Laboratory",
    intro:
      "Explore interactive laboratories and build your understanding of digital logic and spatial computing.",
    meta: {
      difficulty: "Beginner",
      duration: "~15 min",
    },
    circuitLab: {
      title: "Logic Circuit Lab",
      description: "Build Y = (A AND B) XOR B and test both input combinations.",
      open: "Open lab",
    },
    comingSoon: "More labs are coming soon",
    comingSoonNote: "New spatial laboratories are being designed right now.",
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
