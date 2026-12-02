// Malay (Bahasa Melayu) translation strings. Structure must mirror `en.ts`
// exactly — the type constraint in index.ts enforces this at compile time.
import type { TranslationKeys } from "./en";

export const ms: TranslationKeys = {
  welcome: {
    brand: "Spatial AR Logic Lab",
    nav: {
      explore: "Terokai",
      howItWorks: "Cara ia berfungsi",
      about: "Tentang",
    },
    signIn: "Log masuk",
    getStarted: "Mula",
    eyebrow: "Pengkomputeran spatial • Pembelajaran interaktif",
    headline: {
      line1: "Fikir dalam ruang.",
      line2a: "Bina ",
      line2b: "melangkaui",
      line3: "skrin.",
    },
    description:
      "Terokai idea spatial, berinteraksi dengan\npersekitaran 3D pintar, dan ubahkan konsep\nkompleks kepada pengalaman yang mudah difahami.",
    exploreExperience: "Terokai pengalaman",
    trustLine: "Cara baharu untuk menerokai logik spatial.",
    labels: {
      space: "Ruang 3D",
      interaction: "Interaksi",
      logic: "Logik",
    },
    features: {
      explore3d: "Terokai dalam 3D",
      spatialLogic: "Fahami logik spatial",
      interaction: "Belajar melalui interaksi",
    },
    discover: "Terokai apa yang mungkin",
    discoverAria: "Kembali ke atas",
  },
  signup: {
    backToWelcome: "Spatial AR Logic Lab — kembali ke halaman alu-aluan",
    heading: "Cipta akaun anda",
    description:
      "Sertai Spatial AR Logic Lab dan mula terokai pembelajaran spatial dalam 3D dan AR.",
    features: {
      explore3d: "Terokai dalam 3D",
      interactive: "Belajar Secara Interaktif",
      spatialLogic: "Bina Logik Spatial",
    },
    card: {
      heading: "Cipta akaun",
      description: "Mulakan dengan akaun Spatial AR Logic Lab anda.",
    },
    fields: {
      fullName: "Nama Penuh",
      email: "Alamat E-mel",
      password: "Kata Laluan",
      confirm: "Sahkan Kata Laluan",
    },
    placeholders: {
      fullName: "Masukkan nama penuh anda",
      email: "Masukkan e-mel anda",
      password: "Cipta kata laluan",
      confirm: "Sahkan kata laluan anda",
    },
    req: {
      length: "Sekurang-kurangnya 8 aksara",
      uppercase: "Satu huruf besar",
      number: "Satu nombor",
    },
    showPassword: "Tunjuk kata laluan",
    hidePassword: "Sembunyi kata laluan",
    submit: "Cipta akaun",
    goToSignIn: "Log masuk sebaliknya",
    hasAccount: "Sudah ada akaun?",
    signIn: "Log masuk",
    errors: {
      required: "Medan ini diperlukan.",
      invalidEmail: "Masukkan alamat e-mel yang sah.",
      emailExists: "Akaun dengan e-mel ini sudah wujud.",
      serverValidation: "Pelayan menolak beberapa medan — semak input anda dan cuba lagi.",
      serverNetwork: "Tidak dapat menghubungi perkhidmatan pendaftaran. Semak sambungan anda dan cuba lagi.",
      mismatch: "Kata laluan tidak sepadan.",
    },
  },
  verify: {
    heading: "Sahkan e-mel anda",
    description:
      "Kami telah menghantar pautan pengesahan ke e-mel anda.\nSemak kotak masuk anda dan klik pautan itu untuk\nmengaktifkan akaun anda.",
    features: {
      secure: "Akaun Selamat",
      identity: "Sahkan Identiti",
      start: "Mula Belajar",
    },
    card: {
      heading: "Semak e-mel anda",
      subheading: "Kami telah menghantar pautan pengesahan ke",
    },
    emailUnknown: "Tiada e-mel direkodkan — mula dari halaman Cipta Akaun",
    steps: {
      1: "Buka kotak masuk e-mel anda.",
      2: "Cari mesej daripada Spatial AR Logic Lab.",
      3: "Klik \"Sahkan E-mel\" untuk mengaktifkan akaun anda.",
    },
    openEmail: "Buka E-mel Saya",
    resendPrompt: "Tidak menerima e-mel?",
    resendIn: "Hantar semula e-mel ({s}s)",
    resending: "Menghantar semula…",
    resend: "Hantar semula e-mel",
    resendUnavailable:
      "Penghantaran e-mel belum tersedia — projek ini tiada perkhidmatan pengesahan, jadi tiada e-mel dihantar.",
    backToSignup: "Kembali ke Cipta Akaun",
    demoViewSuccess: "Demo: pratonton halaman kejayaan pengesahan",
  },
  verified: {
    heading: "E-mel disahkan!",
    description:
      "E-mel anda telah disahkan dengan jayanya.\nAkaun anda kini aktif dan sedia untuk digunakan.",
    features: {
      accountActive: "Akaun Aktif",
      emailVerified: "E-mel Disahkan",
      continueSetup: "Teruskan Persediaan",
    },
    card: {
      heading: "Pengesahan berjaya!",
      description: "E-mel anda telah disahkan dan akaun anda\nkini aktif.",
    },
    badge: "Disahkan",
    notice:
      "Keadaan demo: projek ini tiada bahagian belakang pengesahan, jaya kejayaan ini tidak disahkan oleh mana-mana pelayan dan tiada akaun dicipta.",
    progress: {
      account: "Akaun dicipta",
      email: "E-mel disahkan",
      profile: "Lengkapkan profil anda",
      claimed: "Dituntut — tidak disahkan pelayan",
      pending: "Belum selesai",
    },
    completeProfile: "Lengkapkan Profil Saya",
    profileUnavailable:
      "Pelengkapan profil belum tersedia — aplikasi ini tiada langkah profil dan tiada akaun dicipta.",
    goToDashboard: "Pergi ke Papan Pemuka",
    dashboardUnavailable:
      "Tiada papan pemuka dalam aplikasi ini lagi — makmal ialah skrin utama.",
  },
  signin: {
    heading: "Selamat datang kembali",
    invalidEmail: "Masukkan alamat e-mel yang sah.",
    description:
      "Log masuk untuk meneruskan perjalanan pembelajaran spatial anda dari tempat anda berhenti.",
    card: {
      heading: "Log masuk",
      description: "Log masuk ke akaun Spatial AR Logic Lab anda.",
    },
    submit: "Log masuk",
    noAccount: "Tidak ada akaun?",
    devDefaultHint:
      "Binaan pembangunan: log masuk disahkan oleh API pengesahan aplikasi. Pentadbir pembangunan yang disemai tersedia — e-mel admin@email.com, kata laluan admin123123 (putar sebelum produksi).",
    errors: {
      required: "Masukkan e-mel dan kata laluan anda.",
      invalid: "E-mel atau kata laluan tidak sah.",
      invalidEmail: "Masukkan alamat e-mel yang sah.",
      network: "Tidak dapat menghubungi perkhidmatan log masuk. Semak sambungan anda dan cuba lagi.",
    },
  },
  login: {
    heading: "Selamat Datang Kembali!",
    description:
      "Log masuk untuk terus menerokai persekitaran spatial, belajar, dan mencipta bersama Spatial AR Logic Lab.",
    card: {
      description: "Log masuk ke akaun anda untuk meneruskan.",
    },
    placeholders: {
      email: "Masukkan alamat e-mel anda",
      password: "Masukkan kata laluan anda",
    },
    remember: "Ingat saya",
    forgot: "Lupa kata laluan?",
    forgotUnavailable:
      "Pemulihan kata laluan belum tersedia — aplikasi ini tiada perkhidmatan pengesahan untuk menghantar e-mel tetapan semula.",
    noAccount: "Tidak ada akaun?",
    createAccount: "Cipta Akaun",
    features: {
      explore: "Terokai dalam 3D",
      logic: "Fahami Logik Spatial",
      interaction: "Belajar Melalui Interaksi",
    },
  },
  journey: {
    step: {
      aria: "Kemajuan onboarding akaun",
      account: "Akaun Dicipta",
      email: "E-mel Disahkan",
      profile: "Lengkapkan Profil",
      started: "Mula",
    },
  },
  profile: {
    heading: "Lengkapkan\nprofil anda",
    description:
      "Beritahu kami sedikit tentang diri anda untuk\nmemperibadikan pengalaman pembelajaran spatial, 3D dan AR anda.",
    features: {
      personalize: "Peribadikan\nPengalaman Anda",
      relevant: "Dapatkan Kandungan\nRelevan",
      unlock: "Buka Semua\nCiri",
    },
    info: {
      heading: "Maklumat Profil",
      description: "Maklumat ini membantu kami menyesuaikan pengalaman anda.",
    },
    fields: {
      fullName: "Nama Penuh",
      matric: "No. Matrik / Pelajar (Pilihan)",
      role: "Peranan",
      institution: "Institusi",
      programme: "Program / Bidang",
      year: "Tahun / Tahap",
      level: "Tahap Pengalaman",
    },
    placeholders: {
      fullName: "Masukkan nama penuh anda",
      matric: "cth., A24MJ4015",
    },
    roles: {
      student: "Pelajar",
      educator: "Pendidik",
      researcher: "Penyelidik",
      professional: "Profesional",
      other: "Lain-lain",
    },
    institutions: {
      utm: "Universiti Teknologi Malaysia (UTM)",
      other: "Lain-lain",
    },
    programmes: {
      software: "Kejuruteraan Perisian",
      computer: "Sains Komputer",
      electrical: "Kejuruteraan Elektrik",
      other: "Lain-lain",
    },
    years: {
      year: "Tahun {y}",
    },
    levels: {
      1: "Pemula",
      2: "Pertengahan",
      3: "Lanjutan",
      4: "Mahir",
    },
    interests: {
      heading: "Minat (Pilih sekurang-kurangnya satu)",
      more: "+ Lagi",
      spatial: "Pengkomputeran Spatial",
      ar: "Realiti Tambahan (AR)",
      "3d": "Pemodelan 3D",
      ai: "Kecerdasan Buatan",
      algorithms: "Algoritma",
      sysdesign: "Reka Bentuk Sistem",
      cv: "Penglihatan Komputer",
      robotics: "Robotik",
      se: "Kejuruteraan Perisian",
      math: "Matematik",
      physics: "Fizik",
      gamedev: "Pembangunan Permainan",
      ml: "Pembelajaran Mesin",
      hci: "Interaksi Manusia-Komputer",
    },
    avatar: {
      upload: "Muat naik foto",
      replace: "Ganti",
      remove: "Buang",
      hint: "JPG, PNG atau WebP, sehingga 2MB. Pratonton sahaja — tiada muat naik (tiada bahagian belakang).",
      alt: "Pratonton foto profil",
      type: "Jenis fail tidak disokong — gunakan JPG, PNG atau WebP.",
      size: "Fail terlalu besar — maksimum 2MB.",
    },
    continue: "Teruskan ke Mula",
    skip: "Langkau buat Sekarang",
    saved: "Profil disimpan.",
    saveError: "Tidak dapat menyimpan profil anda. Sila cuba lagi.",
    loadError: "Tidak dapat memuatkan profil anda yang disimpan — anda masih boleh mengisi borang dan menyimpan.",
    errors: {
      required: "Medan ini diperlukan.",
      interest: "Pilih sekurang-kurangnya satu minat.",
    },
  },
  started: {
    badge: "Onboarding 4 daripada 4",
    heading: "Mula dengan\nAR Spatial",
    description:
      "Lawatan ringkas untuk membantu anda menerokai, mencipta,\ndan belajar dalam persekitaran spatial, 3D dan AR.",
    features: {
      explore: "Terokai",
      create: "Cipta",
      learn: "Belajar",
    },
    discover: {
      heading: "Terokai apa yang anda boleh lakukan",
      description: "Terokai ciri utama Spatial AR Logic Lab.",
    },
    slides: {
      explore3d: {
        title: "Terokai dalam 3D",
        description: "Berinteraksi dengan ruang\ndan model 3D imersif.",
      },
      ar: {
        title: "Alami AR",
        description: "Hidupkan idea dalam\ndunia sebenar anda.",
      },
      learn: {
        title: "Belajar & Cipta",
        description: "Bina, uji, dan belajar\nmengikut rentak anda sendiri.",
      },
    },
    carousel: {
      aria: "Slaid ciri",
      prev: "Ciri sebelumnya",
      next: "Ciri seterusnya",
    },
    goToDashboard: "Pergi ke Papan Pemuka",
    tourUnavailable:
      "Lawatan panduan ringkas belum tersedia — tiada lawatan dalam binaan ini. Tutorial terbina dalam makmal merangkumi gerakan tersebut.",
  },
  dash: {
    nav: {
      aria: "Navigasi utama",
      dashboard: "Papan Pemuka",
      labs: "Makmal",
      workspace: "Ruang Kerja 3D",
      resources: "Sumber Pembelajaran",
      projects: "Projek Saya",
    },
    soon: "Sebentar lagi",
    demoAccount: "Akaun demo",
    roleAdmin: "Pentadbir",
    adminScope: "Akses pentadbir — skop demo (tiada bahagian belakang pentadbir)",
    signOut: "Log Keluar",
    account: "Menu akaun",
    help: "Bantuan",
    searchUnavailable: "Carian akan datang — tiada kandungan boleh dicari lagi",
    notifications: {
      aria: "Notifikasi",
    },
    welcome: "Selamat datang kembali, {name}!",
    welcomeDescription: "Teruskan menerokai, belajar dan membina dalam Spatial AR Logic Lab.",
    hero: {
      heading: "Teruskan Perjalanan Spatial Anda",
      description:
        "Terokai persekitaran interaktif dan teruskan mengembangkan pemahaman spatial anda.",
      cta: "Teruskan Menerokai",
    },
    quick: {
      heading: "Terokai Ruang Kerja Anda",
      description: "Akses alat pembelajaran dan penerokaan utama anda.",
      planned: "Akan datang",
      labs: {
        title: "Makmal",
        description: "Terokai persekitaran pembelajaran spatial yang tersedia.",
        cta: "Terokai Makmal",
      },
      workspace: {
        title: "Ruang Kerja 3D",
        description: "Berinteraksi dengan objek 3D dan model spatial yang disokong.",
        cta: "Buka Ruang Kerja",
      },
      resources: {
        title: "Sumber Pembelajaran",
        description: "Temui pelajaran, konsep dan bahan pembelajaran.",
      },
      projects: {
        title: "Projek Saya",
        description: "Akses dan urus projek serta eksperimen anda yang disimpan.",
      },
    },
    labs: {
      heading: "Makmal Pilihan",
    },
    onboardingDone: "Onboarding selesai",
    profileReminder: {
      heading: "Lengkapkan profil anda",
      body: "Tambahkan maklumat yang tinggal untuk memperibadikan pengalaman anda.",
      cta: "Lengkapkan Profil",
    },
    progress: {
      heading: "Kemajuan Pembelajaran Anda",
      empty: "Mulakan makmal pertama anda untuk mula menjejaki kemajuan anda.",
    },
    activity: {
      heading: "Aktiviti Terkini",
      empty: "Tiada aktiviti terkini lagi. Mula terokai Spatial AR Logic Lab untuk melihat aktiviti anda di sini.",
    },
  },
  nav: {
    appTitle: "Makmal Logik AR Spatial",
    start: "Mula belajar",
    back: "Kembali",
    settings: "Tetapan",
    language: "Bahasa",
  },
  home: {
    heading: "Belajar logik digital secara praktikal",
    intro:
      "Bina litar logik sebenar dalam realiti terimbuh. Seret gerbang ke atas papan litar, uji litar tersebut, dan lihat lampu LED menyala — dengan gerakan tangan atau sentuhan.",
    features: {
      ar: "Ruang kerja AR berasaskan kamera",
      gestures: "Gerakan cubit dan seret dengan tangan",
      fallback: "Sentiasa boleh dimainkan dengan sentuhan atau tetikus",
      tutor: "Penutor AI dwibahasa untuk penerangan",
    },
  },
  labSelect: {
    heading: "Pilih Makmal",
    intro:
      "Terokai makmal interaktif dan bina kefahaman anda tentang logik digital dan pengkomputeran spatial.",
    meta: {
      difficulty: "Pemula",
      duration: "~15 minit",
    },
    circuitLab: {
      title: "Makmal Litar Logik",
      description: "Bina Y = (A AND B) XOR B dan uji kedua-dua kombinasi input.",
      open: "Buka makmal",
    },
    comingSoon: "Makmal lain akan datang tidak lama lagi",
    comingSoonNote: "Makmal spatial baharu sedang direka sekarang.",
  },
  onboarding: {
    heading: "Sebelum kita mula",
    cameraTitle: "1. Akses kamera",
    cameraBody:
      "Makmal ini menggunakan kamera anda untuk meletakkan papan litar di hadapan anda. Video anda kekal pada peranti ini — ia tidak dimuat naik.",
    grantCamera: "Aktifkan kamera",
    cameraDenied:
      "Akses kamera telah ditolak. Anda masih boleh menamatkan pelajaran menggunakan kawalan sentuhan pada papan.",
    cameraUnavailable:
      "Kamera tidak tersedia buat masa ini (mungkin digunakan oleh aplikasi lain). Anda boleh teruskan dengan kawalan sentuhan.",
    gesturesTitle: "2. Cara berinteraksi",
    gesturePinch: "Cubit ibu jari dan jari telunjuk anda untuk mengambil gerbang",
    gestureDrag: "Seret tangan anda untuk menggerakkan gerbang ke soket yang diserlahkan",
    gestureRelease: "Lepaskan cubitan untuk melepaskan gerbang — ia akan berklik ke tempatnya",
    fallbackTitle: "Tiada penjejakan tangan? Tiada masalah.",
    fallbackBody:
      "Seret gerbang dengan jari atau tetikus pada bila-bila masa. Penjejakan tangan adalah pilihan — pelajaran berfungsi sepenuhnya dengan sentuhan.",
    startLab: "Masuk ke makmal",
    skipTutorial: "Masuk dengan sentuhan sahaja",
  },
  intro: {
    heading: "Apa yang anda akan pelajari",
    gatesTitle: "Gerbang logik membuat keputusan",
    gatesBody:
      "Gerbang ialah mesin keputusan yang kecil. Berikan dua input dan ia menghasilkan satu output mengikut peraturan yang tetap.",
    andNote: "1 hanya jika kedua-dua input ialah 1",
    xorNote: "1 apabila kedua-dua input berbeza",
    circuitTitle: "Litar yang akan anda bina",
    circuitBody:
      "Dua gerbang bekerja bersama: gerbang AND menggabungkan A dan B menjadi G1, kemudian gerbang XOR menggabungkan G1 dengan B untuk menghasilkan Y.",
    outcomeTitle: "Apa yang akan anda capai",
    outcomeBody:
      "Anda akan meletakkan kedua-dua gerbang di makmal AR, kemudian menguji litar dengan kes berpandukan dan meneroka apa yang dilakukan oleh input. Lampu LED menunjukkan output sebenar litar.",
    continue: "Teruskan",
  },
  workspace: {
    objectiveLabel: "Objektif",
    objectives: {
      "place-and": "Seret gerbang AND ke dalam soket yang diserlahkan",
      "place-xor": "Sekarang seret gerbang XOR ke soket yang satu lagi",
      "run-tests": "Uji litar: tetapkan A=1, B=1, kemudian A=0, B=1",
      complete: "Pelajaran selesai",
    },
    inventory: "Komponen",
    spawnAnd: "Gerbang AND",
    spawnXor: "Gerbang XOR",
    gateExpression: { and: "A AND B", xor: "A XOR B" },
    gatePlaced: "Telah diletakkan",
    gateReady: "Sedia untuk diletakkan",
    gateLocked: "Letakkan gerbang yang satu lagi dahulu",
    reset: "Set semula ruang kerja",
    resetConfirmTitle: "Set semula ruang kerja?",
    resetConfirmBody: "Semua gerbang yang diletakkan akan dibuang dan pelajaran bermula semula dari langkah 1.",
    resetConfirm: "Set semula",
    cancel: "Batal",
    buildMode: "Bina",
    testMode: "Uji",
    handTrackingOn: "Aktifkan penjejakan tangan",
    handTrackingOff: "Nyahaktifkan penjejakan tangan",
    testHeading: "Uji litar",
    testProgress: "{done} daripada 2 kes ujian disahkan",
    input: "Input",
    exploreTitle: "Cuba input tersebut",
    exploreBody: "Tukar A dan B untuk melihat cara litar sasaran bertindak balas. LED sebenar menjadi aktif apabila kedua-dua gerbang diletakkan.",
    explorePreview: "Pratonton litar sasaran — bukan litar anda lagi",
    circuitReady: "Litar sedia — uji di bawah",
    circuitIncomplete: "Litar belum lengkap — letakkan kedua-dua gerbang dahulu",
    invalidPlacement: "Gerbang itu tidak sesuai di situ. Cuba soket yang diserlahkan.",
    cancelledPlacement: "Gerbang kembali ke dulang. Seret ia ke atas soket untuk meletakkannya.",
    trackingLostBanner: "Penjejakan tangan berhenti — kekalkan tangan anda kelihatan, atau teruskan dengan sentuhan.",
    cameraInterruptedBanner: "Kamera terganggu — pelajaran diteruskan dengan kawalan sentuhan.",
    exitConfirmTitle: "Tinggalkan pelajaran?",
    exitConfirmBody: "Kemajuan pelajaran anda akan ditetapkan semula apabila anda keluar. Anda boleh memulakan makmal semula pada bila-bila masa.",
    exitStay: "Kekal",
    exitLeave: "Keluar",
    testPassed:
      "Y = 0 — lampu LED tidak menyala. Dengan A=1, B=1, gerbang AND mengeluarkan 1, dan 1 XOR 1 = 0.",
    testPassed2:
      "Y = 1 — lampu LED menyala! Dengan A=0, B=1, gerbang AND mengeluarkan 0, dan 0 XOR 1 = 1.",
    testWrong:
      "Bukan salah satu kes berpandukan lagi. Cuba A=1 dengan B=1 dahulu, kemudian A=0 dengan B=1.",
    completionTitle: "Kerja yang bagus!",
    completionBody:
      "Anda telah membina Y = (A AND B) XOR B dan mengesahkan kedua-dua kes. XOR keputusan AND dengan B menentukan lampu LED.",
    caseBadge1: "Kes 1: A=1, B=1 → LED tidak menyala",
    caseBadge2: "Kes 2: A=0, B=1 → LED menyala",
    guidedNote:
      "Kedua-dua kes ini ialah titik semak berpandukan — terdapat empat kombinasi input secara keseluruhan. Cuba semuanya!",
    truthTableTitle: "Keempat-empat kombinasi",
    truthTableHeaderA: "A",
    truthTableHeaderB: "B",
    truthTableHeaderY: "Y",
    completionNext: "Apa seterusnya? Bina semula litar untuk berlatih, atau kembali ke halaman utama.",
    backToHome: "Kembali ke halaman utama",
    restart: "Cuba makmal lagi",
    tracking: {
      unavailable: "Penjejakan tangan dimatikan — gunakan sentuhan",
      initializing: "Memulakan penjejakan tangan…",
      searching: "Tunjukkan tangan anda ke kamera",
      tracking: "Penjejakan tangan aktif",
      lost: "Tangan hilang — tunjukkan tangan anda semula",
    },
    camera: {
      idle: "Kamera sedia",
      requesting: "Meminta kamera…",
      active: "Kamera aktif",
      denied: "Kamera disekat — mod sentuhan",
      unavailable: "Kamera tidak tersedia — mod sentuhan",
      busy: "Kamera sibuk — mod sentuhan",
      interrupted: "Kamera terganggu — mod sentuhan",
    },
  },
  tutor: {
    open: "Buka penutor AI",
    close: "Tutup penutor",
    title: "Penutor AI",
    placeholder: "Tanya tentang litar ini…",
    send: "Hantar",
    intro:
      "Hai! Saya boleh menerangkan cara litar ini berfungsi atau sebab lampu LED berkelakuan begitu. Apa yang anda ingin ketahui?",
    thinking: "Sedang berfikir…",
    unavailable:
      "Penutor tidak tersedia buat masa ini. Pelajaran tetap berfungsi tanpanya — cuba lagi nanti.",
    hintTitle: "Petunjuk",
    hint:
      "Gerbang AND hanya mengeluarkan 1 apabila kedua-dua input ialah 1. XOR mengeluarkan 1 apabila kedua-dua inputnya berbeza.",
  },
  settings: {
    theme: {
      label: "Tema",
      description: "Pilih rupa aplikasi: ikut peranti anda, atau sentiasa cerah atau gelap.",
      system: "Sistem",
      light: "Cerah",
      dark: "Gelap",
    },
    language: {
      label: "Bahasa",
      description: "Bahasa antara muka untuk keseluruhan aplikasi.",
    },
    fontSize: {
      label: "Saiz teks",
      description: "Menjadikan semua teks lebih besar atau kecil di seluruh aplikasi.",
      small: "Kecil",
      default: "Lalai",
      large: "Besar",
    },
  },
  states: {
    loading: "Memuatkan…",
    error: "Sesuatu masalah telah berlaku",
    retry: "Cuba lagi",
    permissionTitle: "Kebenaran kamera diperlukan",
  },
};
