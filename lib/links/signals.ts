// Link signals with weights and wording (ARCHITECTURE.md §5, link signals). IDs are stored in
// the database alongside rule IDs: never rename them.

export type LinkSignal = {
  id: string;
  weight: number;
  hard?: boolean;
  title: { ms: string; en: string };
  detail: { ms: string; en: string };
  chip: { ms: string; en: string };
};

export const LINK_SIGNALS: LinkSignal[] = [
  {
    id: "safe_browsing",
    weight: 50,
    hard: true,
    title: { ms: "Pautan disenaraikan sebagai berbahaya", en: "Link is listed as dangerous" },
    detail: {
      ms: "Google Safe Browsing menyenaraikan pautan ini sebagai penipuan atau perisian jahat.",
      en: "Google Safe Browsing lists this link as phishing or malware.",
    },
    chip: { ms: "Disenarai berbahaya", en: "Listed as dangerous" },
  },
  {
    id: "urlhaus_listed",
    weight: 50,
    hard: true,
    title: { ms: "Pautan dikenali menyebarkan perisian jahat", en: "Link known to spread malware" },
    detail: {
      ms: "Pangkalan data URLhaus menyenaraikan pautan ini sebagai tempat muat turun perisian jahat.",
      en: "The URLhaus database lists this link as a place that downloads malware.",
    },
    chip: { ms: "Disenarai perisian jahat", en: "Listed as malware" },
  },
  {
    id: "vt_malicious",
    weight: 50,
    hard: true,
    title: { ms: "Pautan dikesan berbahaya", en: "Link detected as dangerous" },
    detail: {
      ms: "Beberapa pengimbas keselamatan menandakan pautan ini berbahaya.",
      en: "Several security scanners mark this link as dangerous.",
    },
    chip: { ms: "Dikesan berbahaya", en: "Detected as dangerous" },
  },
  {
    id: "vt_flagged",
    weight: 20,
    title: { ms: "Pautan ditanda mencurigakan", en: "Link marked suspicious" },
    detail: {
      ms: "Satu pengimbas keselamatan menandakan pautan ini.",
      en: "One security scanner marks this link.",
    },
    chip: { ms: "Ditanda mencurigakan", en: "Marked suspicious" },
  },
  {
    id: "userinfo_trick",
    weight: 50,
    hard: true,
    title: { ms: "Pautan menyembunyikan alamat sebenar", en: "Link hides its real address" },
    detail: {
      ms: "Bahagian sebelum tanda @ dalam pautan hanya umpan. Pautan ini sebenarnya pergi ke alamat selepas @.",
      en: "The part before the @ sign is only bait. The link really goes to the address after the @.",
    },
    chip: { ms: "Alamat palsu (@)", en: "Fake address (@)" },
  },
  {
    id: "brand_lookalike",
    weight: 30,
    title: { ms: "Pautan menyamar sebagai laman rasmi", en: "Link pretends to be an official site" },
    detail: {
      ms: "Nama bank atau agensi ada dalam alamat, tetapi ini bukan laman rasmi mereka.",
      en: "A bank or agency name is in the address, but this is not their official site.",
    },
    chip: { ms: "Bukan laman rasmi", en: "Not the official site" },
  },
  {
    // 4 Dec: the message says "Maybank" but no link in it goes to a Maybank domain. Catches
    // phish whose link address carries no brand word at all.
    id: "brand_mismatch",
    weight: 25,
    title: { ms: "Pautan bukan laman organisasi yang disebut", en: "The link isn't the organisation named" },
    detail: {
      ms: "Mesej ini menyebut bank atau agensi, tetapi pautannya tidak pergi ke laman rasmi mereka. Semak melalui aplikasi atau alamat rasmi mereka sendiri.",
      en: "The message names a bank or agency, but its link doesn't go to their official site. Check through their app or official address instead.",
    },
    chip: { ms: "Bukan pautan rasmi", en: "Not their link" },
  },
  {
    id: "young_domain",
    weight: 25,
    title: { ms: "Laman web yang sangat baharu", en: "A very new website" },
    detail: {
      ms: "Alamat ini didaftarkan kurang daripada 30 hari lalu. Penipu selalu guna laman baharu.",
      en: "This address was registered less than 30 days ago. Scammers often use new sites.",
    },
    chip: { ms: "Laman baharu", en: "New website" },
  },
  {
    id: "ip_or_punycode",
    weight: 20,
    title: { ms: "Alamat pautan yang luar biasa", en: "An unusual link address" },
    detail: {
      ms: "Pautan guna nombor IP atau huruf yang menyamar sebagai huruf biasa.",
      en: "The link uses a raw IP number or disguised letters.",
    },
    chip: { ms: "Alamat luar biasa", en: "Unusual address" },
  },
  {
    id: "risky_tld",
    weight: 10,
    title: { ms: "Hujung alamat yang berisiko", en: "A risky address ending" },
    detail: {
      ms: "Hujung alamat ini (contohnya .xyz atau .top) sering digunakan penipu.",
      en: "This ending (for example .xyz or .top) is often used by scammers.",
    },
    chip: { ms: "Hujung alamat berisiko", en: "Risky ending" },
  },
  {
    id: "shortener",
    weight: 5,
    title: { ms: "Pautan dipendekkan", en: "Shortened link" },
    detail: {
      ms: "Pautan pendek menyembunyikan ke mana ia sebenarnya pergi.",
      en: "Short links hide where they really go.",
    },
    chip: { ms: "Pautan pendek", en: "Short link" },
  },
  {
    id: "free_host",
    weight: 15,
    title: { ms: "Laman dibina di perkhidmatan percuma", en: "Site built on a free website service" },
    detail: {
      ms: "Bank dan agensi tidak guna laman percuma seperti Weebly atau Wix. Penipu suka guna kerana mudah dan percuma.",
      en: "Banks and agencies don't use free site builders like Weebly or Wix. Scammers do, because they are quick and free.",
    },
    chip: { ms: "Laman percuma", en: "Free website" },
  },
  {
    id: "login_words",
    weight: 10,
    title: { ms: "Pautan minta log masuk atau pengesahan", en: "Link asks you to log in or verify" },
    detail: {
      ms: "Alamat ini ada perkataan seperti login, sahkan atau kemaskini, tetapi ini bukan laman rasmi.",
      en: "The address has words like login, verify or update, but it is not an official site.",
    },
    chip: { ms: "Minta log masuk", en: "Asks you to log in" },
  },
  {
    id: "busy_address",
    weight: 10,
    title: { ms: "Alamat pautan yang berbelit", en: "A complicated link address" },
    detail: {
      ms: "Alamat ini panjang atau penuh tanda sempang supaya nampak rasmi. Laman sebenar biasanya pendek.",
      en: "This address is long or full of hyphens to look official. Real sites usually have short addresses.",
    },
    chip: { ms: "Alamat berbelit", en: "Complicated address" },
  },
  {
    id: "hidden_tricks",
    // Alone it stays under the caution line: app links (google.com/url?q=…) also hide a link inside.
    weight: 15,
    title: { ms: "Pautan guna helah tersembunyi", en: "Link uses hidden tricks" },
    detail: {
      ms: "Pautan ini guna port luar biasa, huruf yang dikodkan, atau pautan lain yang disorok di dalamnya.",
      en: "This link uses an unusual port, encoded letters, or another link hidden inside it.",
    },
    chip: { ms: "Helah tersembunyi", en: "Hidden tricks" },
  },
  {
    // The `.apk` text rule already forces Bahaya; this only labels the link itself (no extra weight).
    id: "apk_link",
    weight: 0,
    title: { ms: "Pautan fail aplikasi (.apk)", en: "App file link (.apk)" },
    detail: {
      ms: "Pautan ini memuat turun aplikasi terus ke telefon.",
      en: "This link downloads an app straight to the phone.",
    },
    chip: { ms: "Fail aplikasi (.apk)", en: "App file (.apk)" },
  },
];

export const LINK_SIGNAL_BY_ID = new Map(LINK_SIGNALS.map((s) => [s.id, s]));
