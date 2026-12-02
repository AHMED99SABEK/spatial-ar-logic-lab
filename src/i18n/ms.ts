// Malay (Bahasa Melayu) translation strings. Structure must mirror `en.ts`
// exactly — the type constraint in index.ts enforces this at compile time.
import type { TranslationKeys } from "./en";

export const ms: TranslationKeys = {
  nav: {
    appTitle: "Makmal Logik AR Spatial",
    start: "Mula belajar",
    back: "Kembali",
    settings: "Tetapan",
    language: "Bahasa",
  },
  home: {
    brand: "Spatial AR Logic Lab",
    productName: "Spatial AR Logic Lab",
    tagline: "Terokai. Bina. Fahami.",
    taglineDescription:
      "Alami logik digital melalui persekitaran 3D interaktif, gerakan semula jadi dan panduan pintar.",
    heading: "Belajar logik digital secara praktikal",
    intro:
      "Bina litar logik sebenar dalam realiti terimbuh. Seret gerbang ke atas papan litar, uji litar tersebut, dan lihat lampu LED menyala — dengan gerakan tangan atau sentuhan.",
    startLab: "Mula Makmal",
    tutorial: "Tutorial",
    settingsAction: "Tetapan",
    languageAria: "Tukar bahasa (English / Bahasa Melayu)",
  },
  labSelect: {
    heading: "Pilih Makmal Anda",
    circuitLab: {
      previewLabel: "Pratonton litar",
      title: "Makmal Logik Digital",
      description:
        "Bina Y = (A AND B) XOR B dalam ruang kerja 3D tindanan kamera, kemudian uji kombinasi input berpandukan.",
      enter: "Masuki Makmal",
    },
    tags: {
      interaction: "Interaksi 3D",
      tutor: "Penutor AI",
      tracking: "Penjejakan Tangan",
    },
  },
  cameraSetup: {
    heading: "Persediaan Kamera & Penjejakan",
    subheading: "Bersedia untuk interaksi spatial",
    previewLabel: "Pratonton kamera",
    previewHint: "Pratonton kamera akan muncul di sini",
    previewUnavailable: "Kamera tidak tersedia — kawalan sentuhan memastikan pelajaran boleh dimainkan",
    overlayTracking: "Penjejakan aktif",
    overlayWaiting: "Menunggu tangan…",
    permissionExplanation:
      "Kamera anda membolehkan Spatial AR Logic Lab mengesan pergerakan tangan anda dan berinteraksi dengan gerbang logik maya.",
    enableCamera: "Aktifkan Kamera",
    checking: "Meminta kamera dan memulakan penjejakan tangan…",
    retry: "Cuba semula persediaan kamera",
    readiness: {
      heading: "Kesediaan penjejakan",
      permission: "Kebenaran kamera",
      camera: "Ketersediaan kamera",
      tracking: "Penjejakan tangan",
      ready: "Sedia",
      checking: "Menyemak",
      waiting: "Menunggu",
      unavailable: "Tidak tersedia",
    },
    continue: "Teruskan",
    continueTouch: "Teruskan dengan kawalan sentuhan",
    errors: {
      cameraUnavailable:
        "Kamera tidak tersedia atau telah dinafikan. Penjejakan tangan memerlukan akses kamera, tetapi pelajaran tetap boleh dimainkan sepenuhnya dengan sentuhan.",
    },
  },
  tutorial: {
    heading: "Tutorial Gerakan",
    subheading: "Belajar tiga interaksi",
    intro:
      "Anda boleh berinteraksi dengan gerbang logik maya menggunakan pergerakan tangan — atau sentuhan pada bila-bila masa.",
    touchNote: "Pelajaran juga berfungsi sepenuhnya dengan kawalan sentuhan.",
    stepLabel: "Langkah {current} daripada {total}",
    previous: "Sebelumnya",
    next: "Seterusnya",
    finish: "Selesaikan tutorial",
    repeat: "Ulangi",
    liveTracking: "Penjejakan langsung",
    trackingOff: "Penjejakan tangan dimatikan — teruskan dengan Seterusnya, atau gunakan sentuhan dalam makmal",
    recognized: "Dikenali",
    completeTitle: "Tutorial selesai!",
    completeBody:
      "Anda telah mengenal pasti gerakan cubit, seret dan lepaskan. Ia berfungsi dengan cara yang sama pada gerbang logik sebenar.",
    continueToLab: "Teruskan ke Makmal",
    reviewGestures: "Semak semula gerakan",
    steps: {
      pinch: {
        title: "Cubit untuk pegang",
        description: "Cubit ibu jari dan jari telunjuk bersama di atas gerbang untuk memegangnya.",
        expected: "Dijangka: gerbang mengikut cubitan anda sambil dipegang.",
        tryIt: "Cubalah: cubit di mana-mana dengan penjejakan aktif.",
        illustrationLabel: "Ilustrasi: ibu jari dan jari telunjuk mencubit bersama",
      },
      drag: {
        title: "Seret untuk gerak",
        description: "Gerakkan tangan sambil mencubit untuk menyeret gerbang ke soket yang diserlahkan.",
        expected: "Dijangka: gerbang mengikut kedudukan tangan anda.",
        tryIt: "Cubalah: gerakkan tangan sambil mencubit.",
        illustrationLabel: "Ilustrasi: tangan mencubit bergerak dengan anak panah gerakan",
      },
      release: {
        title: "Lepaskan untuk letak",
        description: "Buka cubitan untuk melepaskan gerbang — ia akan terkunci ke soket yang serasi.",
        expected: "Dijangka: gerbang diletakkan ke dalam soket atau kembali ke dulang.",
        tryIt: "Cubalah: lepaskan cubitan selepas bergerak.",
        illustrationLabel: "Ilustrasi: tangan terbuka melepaskan gerbang ke dalam soket",
      },
    },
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
