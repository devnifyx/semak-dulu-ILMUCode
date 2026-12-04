// Red-flag rules as data (ARCHITECTURE.md §5). Adding a rule = adding an entry here.
// Rule IDs are stored in the database: never rename them.
//
// A rule matches when ANY pattern in `any` matches, ALL patterns in `all` match, and (if set)
// the message contains an account number. `hard` rules force a Bahaya verdict.

export type Rule = {
  id: string;
  weight: number;
  hard?: boolean;
  any?: RegExp[];
  all?: RegExp[];
  needsAccount?: boolean;
  title: { ms: string; en: string };
  detail: { ms: string; en: string };
};

export const RULES: Rule[] = [
  {
    // 40 (was 35, tuned 28 Nov): handing over a TAC is the core of account takeover, so a request
    // for one plus a bank's name reaches Bahaya.
    id: "otp_request",
    weight: 40,
    all: [
      /\b(tac|otp|kod (pengesahan|keselamatan|rahsia|tac)|kod \d digit|verification code|security code|one[- ]time (password|passcode|pin))\b/i,
      // An action verb that is NOT a warning: real bank SMS say "jangan kongsi" / "do not share".
      /(?<!\b(?:jangan|jgn|never|not|don'?t)\s+)\b(beri|berikan|bagi|hantar|hantarkan|kongsi|kongsikan|maklumkan|share|send|give|forward|tell|reply)\b/i,
    ],
    title: { ms: "Minta kod TAC atau OTP", en: "Asks for a TAC or OTP code" },
    detail: {
      ms: "Bank tidak pernah minta kod ini. Sesiapa yang ada kod ini boleh keluarkan wang anda.",
      en: "Banks never ask for this code. Anyone with it can take your money.",
    },
  },
  {
    id: "safe_account",
    weight: 35,
    any: [
      /akaun (yang )?selamat/i,
      /\bsafe account\b/i,
      /pindah\w* (semua |segala )?(wang|duit|simpanan)[^.\n]{0,60}(siasatan|selamat)/i,
      /\b(transfer|move) (all )?(your )?(money|savings|funds)[^.\n]{0,60}(investigation|safe)/i,
    ],
    title: { ms: "Minta pindah wang ke “akaun selamat”", en: "Asks you to move money to a “safe account”" },
    detail: {
      ms: "Tiada polis, bank atau agensi kerajaan yang ada “akaun selamat”.",
      en: "No police, bank or government agency has a “safe account”.",
    },
  },
  {
    id: "arrest_threat",
    weight: 25,
    any: [
      /waran tangkap/i,
      /akan ditangkap/i,
      /pengubahan wang haram/i,
      // Added 28 Nov: the fake court / summons call script.
      /saman (anda )?(tertunggak|belum dibayar)/i,
      /notis mahkamah|perintah mahkamah|kes (anda )?(akan )?dibicarakan/i,
      /\b(court (notice|summons|order|case)|outstanding (summons|fines?))\b/i,
      /akaun (anda |puan |tuan |encik )?terlibat/i,
      /\barrest warrant\b/i,
      /will be arrested/i,
      /money laundering/i,
    ],
    title: { ms: "Ugutan tangkap, polis atau mahkamah", en: "Threatens arrest, police or court action" },
    detail: {
      ms: "Ugutan dibuat supaya anda panik dan bertindak cepat.",
      en: "Threats are meant to make you panic and act fast.",
    },
  },
  {
    id: "apk_file",
    weight: 40,
    hard: true,
    any: [/\.apk\b/i],
    title: { ms: "Pautan aplikasi (.apk)", en: "App download link (.apk)" },
    detail: {
      ms: "Aplikasi dari pautan begini boleh mencuri maklumat dan wang dari telefon anda.",
      en: "Apps from links like this can steal information and money from your phone.",
    },
  },
  {
    id: "account_frozen",
    weight: 25,
    any: [
      /akaun[^.\n]{0,40}(dibekukan|digantung|disekat|ditutup|dikunci)/i,
      /\baccount[^.\n]{0,40}(frozen|suspended|blocked|locked|closed|deactivated)/i,
    ],
    title: { ms: "Kononnya akaun dibekukan", en: "Claims your account is frozen" },
    detail: {
      ms: "Ini cara biasa untuk buat anda log masuk ke laman palsu.",
      en: "A common trick to get you to log in on a fake site.",
    },
  },
  {
    id: "impersonation",
    weight: 20,
    any: [
      /\b(lhdn|hasil|pdrm|polis|police|bukit aman|mahkamah|court|bank negara|bnm|kwsp|epf|ssm|jpj|imigresen|immigration|maybank|cimb|public ?bank|rhb|hong leong|ambank|bank islam|bsn|bank rakyat|affin|alliance bank|ocbc|uob|hsbc|pos malaysia|pos ?laju|j&t|ninja ?van|dhl|shopee|lazada|touch ?'?n ?go|tng|tnb|tenaga nasional|mcmc|air selangor|syabas|indah water|unifi|telekom|celcom|maxis|digi|u ?mobile|kkm|perkeso|socso|ptptn|str)\b/i,
    ],
    title: { ms: "Mengaku daripada bank, agensi atau syarikat", en: "Claims to be a bank, agency or company" },
    detail: {
      ms: "Nama organisasi mudah ditiru. Semak melalui nombor atau aplikasi rasmi mereka.",
      en: "Names are easy to copy. Check through their official number or app.",
    },
  },
  {
    // 25 (was 20, tuned 28 Nov): a job/prize offer alone ("RM300 sehari") should reach Berhati-hati.
    id: "prize_or_job",
    weight: 25,
    any: [
      /menang(i)? (hadiah|wang|cabutan)/i,
      /cabutan bertuah/i,
      /tahniah[^.\n]{0,40}(menang|terpilih|hadiah|layak)/i,
      /kerja sambilan|part[- ]time (job|kerja)/i,
      /rm\s?\d+[^.\n]{0,15}(sehari|setiap hari|per day|a day|daily)/i,
      // Added 28 Nov: "task" jobs (like / review products for commission), usually moved to Telegram.
      /\b(tugas\w*|task\w*|review)\b[^.\n]{0,60}\b(komisen|commission)\b|\b(komisen|commission)\b[^.\n]{0,60}\b(tugas\w*|tasks?)\b/i,
      /\byou('ve| have)? won\b/i,
      /congratulations[^.\n]{0,40}(won|winner|selected)/i,
      /\b(like|subscribe|follow)\b[^.\n]{0,30}\b(dapat|dibayar|earn|paid)\b/i,
      // 4 Dec (MCMC/Maybank festive alerts): "tebus voucher RM200", "duit raya percuma".
      /\b(tebus| redeem)\b[^.\n]{0,25}\b(voucher|baucar|kupon|coupon)\b|\b(voucher|baucar|kupon|coupon)\b[^.\n]{0,25}\brm\s?\d/i,
      /\b(duit|wang|cash)\s?(raya|cny|tahun baru|deepavali|Christmas)\b[^.\n]{0,25}\b(percuma|free|sebanyak|rm)/i,
    ],
    title: { ms: "Hadiah atau kerja yang terlalu mudah", en: "A prize or job that's too easy" },
    detail: {
      ms: "Tawaran wang mudah ialah umpan biasa penipu.",
      en: "Offers of easy money are a common scam bait.",
    },
  },
  {
    // Added 28 Nov after the eval: investment scams had no rule at all.
    id: "investment_promise",
    weight: 25,
    any: [
      /\b(untung|keuntungan|pulangan|dividen|profit|returns?)\b[^.\n]{0,30}\d+(\.\d+)?\s?%[^.\n]{0,20}\b(sehari|seminggu|sebulan|setiap (hari|minggu|bulan)|a day|daily|a week|weekly|a month|monthly|per (day|week|month))\b/i,
      /\b\d+(\.\d+)?\s?%[^.\n]{0,20}\b(sehari|seminggu|sebulan|a day|a week|a month|per (day|week|month))\b[^.\n]{0,30}\b(dijamin|guaranteed)\b/i,
      /\b(pulangan|keuntungan|untung) (yang )?dijamin\b|\bguaranteed (returns?|profits?)\b/i,
      // Added 4 Dec: "modal RM1000 jadi RM5000" and forex/trading-group pitches, which have no
      // percentage or "dijamin" but promise a multiplication of money.
      /\b(modal|invest|labur|pelaburan|deposit)\b[^.\n]{0,15}rm\s?[\d,.]+\s?[^.\n]{0,20}\b(jadi|jadi\w*|menjadi|dapat|returns?|become)\b[^.\n]{0,20}rm\s?[\d,.]+/i,
      /\brm\s?[\d,.]+\b[^.\n]{0,25}\b(jadi|menjadi|become|turns? into)\b[^.\n]{0,25}\brm\s?[\d,.]+\b/i,
      /\b(forex|binary|trading|pasaran mata wang)\b[^.\n]{0,40}\b(untung|profit|dijamin|kumpulan|group|vip|kelas|class|signal)\b/i,
      /\b(kumpulan|group|kelas|class)\b[^.\n]{0,15}\b(vip|forex|trading|pelaburan|investment)\b/i,
    ],
    title: { ms: "Janji untung yang terlalu tinggi", en: "Promises returns that are too high" },
    detail: {
      ms: "Pelaburan sebenar tidak menjamin untung besar setiap bulan. Semak di senarai amaran Suruhanjaya Sekuriti.",
      en: "Real investments don't guarantee big monthly profits. Check the Securities Commission's alert list.",
    },
  },
  {
    // Added 28 Nov: the "new number" family scam ("Mak, ni nombor baru adik. Boleh pinjam duit?")
    // had no other signal and came back "Tiada tanda". Needs BOTH a new-number claim and a money
    // request, so "ni nombor baru saya, save ya" doesn't match. Alone it gives Berhati-hati.
    id: "new_number_money",
    weight: 30,
    all: [
      /\b(nombor|nombor telefon|no\.? (telefon|tel|fon)|number) (baru|baharu)\b|\bnew (phone )?number\b|\btukar (nombor|no\.?)\b|\b(telefon|phone|fon|hp)\b[^.\n]{0,15}\b(rosak|hilang|broke|broken|lost)\b/i,
      /\b(pinjam\w*|hutang|duit|wang|rm\s?\d+|pindah\w*|transfer|bank ?in|bayar\w*|lend|borrow|loan|money|cash)\b/i,
    ],
    title: { ms: "Nombor baru, minta wang", en: "A new number asking for money" },
    detail: {
      ms: "Penipu menyamar sebagai anak atau saudara dengan nombor baru. Telefon nombor lama mereka dahulu untuk sahkan.",
      en: "Scammers pretend to be a child or relative on a new number. Call their old number first to check.",
    },
  },
  {
    // Added 28 Nov (eval: TNB / MCMC scams came back "Tiada tanda"): a threat to cut a service.
    id: "cutoff_threat",
    weight: 25,
    any: [
      /\b(bekalan|elektrik|air|talian|nombor( telefon)?|perkhidmatan|akaun (tnb|air)|line)\b[^.\n]{0,40}\b(dipotong|diputuskan|ditamatkan|digantung)\b/i,
      /\b(electricity|water|service|line|(phone )?number)\b[^.\n]{0,40}\b(disconnected|terminated|cut off)\b/i,
    ],
    title: { ms: "Ugutan potong bekalan atau talian", en: "Threatens to cut off a service" },
    detail: {
      ms: "TNB, syarikat air dan telco beri notis bertulis dahulu. Semak bil di aplikasi atau nombor rasmi mereka.",
      en: "TNB, water companies and telcos send written notice first. Check your bill in their official app or number.",
    },
  },
  {
    // Added 28 Nov: the "press 1 to speak to an officer" script of fake court / MCMC / bank calls.
    id: "press_key",
    weight: 15,
    any: [/\btekan (butang |nombor )?\d\b/i, /\bpress (button |key )?\d\b/i],
    title: { ms: "Suruh tekan nombor untuk “pegawai”", en: "Tells you to press a number for an “officer”" },
    detail: {
      ms: "Ini skrip panggilan penipu. Letak telefon dan hubungi agensi itu sendiri.",
      en: "This is a scam call script. Hang up and call the agency yourself.",
    },
  },
  {
    // Added 28 Nov: love scams. Needs an endearment, a money ask AND a typical story (stuck abroad,
    // gift held at customs), so "Sayang, tolong bayar bil api" doesn't match.
    id: "love_money",
    weight: 30,
    all: [
      /\b(sayang|darling|my love|honey|baby|dear)\b/i,
      /\b(clearance fee|yuran|caj|bayar\w*|bank ?in|pindah\w*|transfer|pay|send( me)? money|rm\s?\d|usd|us\$)/i,
      /\b(kastam|customs|clearance|kotak hadiah|gift box|tersekat|terkandas|stuck|stranded|diplomat|lapangan terbang|airport|klia|luar negara|overseas|abroad)\b/i,
    ],
    title: { ms: "Kenalan “sayang” minta wang", en: "An online “love” asking for money" },
    detail: {
      ms: "Penipu cinta bina hubungan berbulan-bulan, kemudian minta wang untuk kastam, tiket atau kecemasan.",
      en: "Love scammers build trust for months, then ask for money for customs, tickets or an emergency.",
    },
  },
  {
    // Added 28 Nov: fake government aid (STR / Rahmah) claim forms. Needs a link that is NOT .gov.my.
    id: "aid_claim_link",
    weight: 25,
    all: [
      /\b(bantuan|sumbangan|str|bkm|rahmah|subsidi|insentif|geran|pampasan|bayaran balik|aid|subsidy|grant|refund|compensation)\b/i,
      /\b(layak|tuntut\w*|mohon|daftar|isi|kemas ?kini|claim|apply|eligible|register)\b/i,
      /(?:https?:\/\/|www\.)(?![^\s/]*\.gov\.my(?:[/\s?#]|$))\S+/i,
    ],
    title: { ms: "Tuntut bantuan melalui pautan", en: "Claim aid through a link" },
    detail: {
      ms: "Bantuan kerajaan dimohon di laman rasmi .gov.my sahaja, bukan melalui pautan dalam mesej.",
      en: "Government aid is applied for only on official .gov.my sites, not through links in messages.",
    },
  },
  {
    // Added 28 Nov: "easy loan, no CTOS check, pay the fee first". Real lenders take fees from the loan.
    id: "loan_upfront_fee",
    weight: 30,
    all: [
      /\b(pinjaman|pembiayaan|loan)\b/i,
      /\b(yuran|caj|fee|deposit|duti setem|stamp duty|bayar\w*)\b[^.\n]{0,40}\b(dahulu|dulu|terlebih dahulu|first|upfront|in advance)\b|\b(yuran (guaman|proses|pemprosesan|insurans)|processing fee|legal fee|upfront fee)\b/i,
    ],
    title: { ms: "Pinjaman yang minta yuran dahulu", en: "A loan that wants a fee first" },
    detail: {
      ms: "Pemberi pinjaman sah tidak minta bayaran sebelum wang diluluskan. Semak lesen di senarai KPKT atau Bank Negara.",
      en: "Real lenders don't ask for payment before the loan is paid out. Check their licence with KPKT or Bank Negara.",
    },
  },
  {
    id: "pay_personal",
    weight: 15,
    any: [/\b(pindah\w*|transfer|bayar|bayaran|deposit|masukkan wang|pay)\b/i],
    needsAccount: true,
    title: { ms: "Minta bayar ke nombor akaun", en: "Asks you to pay into an account number" },
    detail: {
      ms: "Semak nombor akaun di Semak Mule sebelum pindah sebarang wang.",
      en: "Check the account number on Semak Mule before sending any money.",
    },
  },
  {
    id: "parcel_stuck",
    weight: 15,
    all: [
      /\b(bungkusan|parcel|kiriman|barang(an)? anda|package)\b/i,
      /(tertahan|ditahan|kastam|customs|gagal dihantar|tidak dapat dihantar|could not be delivered|undeliver\w*|on hold)/i,
    ],
    title: { ms: "Bungkusan kononnya tertahan", en: "Parcel supposedly stuck" },
    detail: { ms: "Cerita biasa dalam penipuan.", en: "A common scam story." },
  },
  {
    id: "secrecy",
    weight: 15,
    any: [
      // "tell", not "share": real bank SMS warn "jangan kongsi (kod) dengan sesiapa".
      /jangan (beritahu|bagitahu|cerita)\w*[^.\n]{0,30}(sesiapa|keluarga|orang|siapa)/i,
      /\brahsiakan\b/i,
      /\bsulit\b/i,
      /(don'?t|do not) tell (anyone|anybody|your family)/i,
      /keep (this|it) (a )?(secret|confidential)/i,
    ],
    title: { ms: "Minta rahsiakan", en: "Asks you to keep it secret" },
    detail: {
      ms: "Penipu tidak mahu anda bertanya keluarga atau sesiapa.",
      en: "Scammers don't want you to ask family or anyone else.",
    },
  },
  {
    id: "urgency",
    weight: 10,
    any: [
      /\bsegera\b/i,
      /dalam (masa )?\d+ (jam|minit|hari)/i,
      /hari ini juga/i,
      /tindakan undang-undang/i,
      /within \d+ (hours?|minutes?|days?)/i,
      /\b(urgent|immediately|act now)\b/i,
      /\b(slot|tempat|tawaran) terhad\b|\blimited (slots?|offer|time)\b/i,
    ],
    title: { ms: "Tekanan masa", en: "Time pressure" },
    detail: {
      ms: "Supaya anda tidak sempat berfikir atau bertanya.",
      en: "So you don't have time to think or ask anyone.",
    },
  },
  // ——— Files, remote access and hard-to-trace payments (29 Nov). SemakDulu never opens files:
  // it reads the file's name and what the message asks you to do with it.
  {
    // Nobody sends a real document as a Windows program. Includes the double-extension trick
    // ("Invois.pdf.exe"). Not ".com" or ".js", which appear in ordinary web addresses.
    id: "program_file",
    weight: 40,
    hard: true,
    any: [/\b[\w()-]+\.(exe|scr|bat|cmd|lnk|msi|vbs|hta|iso|ps1|jar)\b/i],
    title: { ms: "Fail program yang berbahaya", en: "A dangerous program file" },
    detail: {
      ms: "Fail ini ialah program, bukan dokumen. Jika dibuka, ia boleh memasang perisian jahat pada komputer.",
      en: "This file is a program, not a document. Opening it can install malware on the computer.",
    },
  },
  {
    // Weak alone (friends zip photos); strong with open_on_pc, as in the fake-patient X-ray scam.
    id: "archive_file",
    weight: 20,
    any: [/\b[\w()-]+\.(rar|zip|7z)\b/i],
    title: { ms: "Fail termampat (.rar / .zip)", en: "A compressed file (.rar / .zip)" },
    detail: {
      ms: "Fail begini boleh menyembunyikan program jahat di dalamnya.",
      en: "Files like this can hide a harmful program inside.",
    },
  },
  {
    // The giveaway of file-based malware: it only runs on a computer, so they push you there.
    // A dot inside a word ("Rekod.rar") doesn't end the sentence; a full stop before a space does.
    id: "open_on_pc",
    weight: 35,
    any: [
      /\b(open|opened|view|viewed|run|download)\b(?:[^.\n]|\.(?=\w)){0,30}\b(on|using|with|from) (a |your |the )?(pc|computer|laptop|desktop)\b/i,
      /\b(won'?t|will not|may not|might not|can'?t|cannot|doesn'?t|does not|not)\b(?:[^.\n]|\.(?=\w)){0,25}\b(load|open|work|display|view|show)\b(?:[^.\n]|\.(?=\w)){0,40}\b(phone|mobile|handphone|smartphone)\b/i,
      /\b(di)?buka\b(?:[^.\n]|\.(?=\w)){0,25}\b(di|guna|gunakan|menggunakan|melalui|dalam|pada) (pc|komputer|laptop|desktop)\b/i,
      /\b(tak|tidak|x) (boleh|dapat|akan)\b(?:[^.\n]|\.(?=\w)){0,20}\b(buka|dibuka|lihat|dilihat|baca|dibaca)\b(?:[^.\n]|\.(?=\w)){0,25}\b(telefon|handphone|hp|fon|phone)\b/i,
    ],
    title: { ms: "Minta buka fail di komputer", en: "Asks you to open a file on a computer" },
    detail: {
      ms: "Penipu suruh buka di komputer kerana program jahat mereka hanya berjalan di sana.",
      en: "Scammers ask for a computer because their harmful program only runs there.",
    },
  },
  {
    // A sender number outside Malaysia, e.g. in a WhatsApp screenshot's header. Weak: family
    // abroad message too.
    id: "foreign_number",
    weight: 10,
    // "+" and a country code other than 60, then 7–12 more digits in any grouping.
    any: [/(?<![\w+])\+(?!60)[1-9]\d{0,2}(?:[\s-]?\d){7,12}\b/],
    title: { ms: "Nombor dari luar negara", en: "A number from outside Malaysia" },
    detail: {
      ms: "Nombor ini bukan nombor Malaysia. Berhati-hati jika anda tidak kenal pengirim.",
      en: "This isn't a Malaysian number. Be careful if you don't know the sender.",
    },
  },
  {
    // "Bank officers" asking you to install a screen-sharing app, then taking over the phone.
    // Only a request counts: "abang guna AnyDesk untuk kerja" or "share screen dalam Teams" don't.
    id: "remote_access",
    weight: 35,
    any: [
      /\b(muat ?turun|download|install|pasang|daftar|buka|open)\b[^.\n]{0,30}\b(any ?desk|teamviewer|rustdesk|quick ?support|airdroid|ultraviewer|supremo)\b/i,
      /\b(sila|tolong|boleh|please|can you|could you)\s+(kongsi|share)\s*(skrin|screen)\b/i,
    ],
    title: { ms: "Minta pasang aplikasi kawalan jauh", en: "Asks you to install a remote-control app" },
    detail: {
      ms: "Aplikasi seperti AnyDesk membolehkan orang lain mengawal telefon anda dan masuk ke akaun bank.",
      en: "Apps like AnyDesk let someone else control your phone and get into your bank account.",
    },
  },
  {
    // Gift-card codes are cash that can't be traced or reversed.
    id: "gift_card_pay",
    weight: 30,
    all: [
      /\b(kad|cards?|baucar|vouchers?)\b[^.\n]{0,15}\b(google play|play store|itunes|apple|steam|razer|reload|top[- ]?up)\b|\b(google play|itunes|apple|steam|razer gold)\b[^.\n]{0,10}\b(gift ?cards?|kad|cards?)\b/i,
      /\b(hantar|hantarkan|bagi|berikan|beri|send|give|share|kongsi|snap|ambil gambar|photo)\b[^.\n]{0,40}\b(kod|codes?|pins?|nombor|numbers?|belakang|back)\b/i,
    ],
    title: { ms: "Minta bayar dengan kad hadiah", en: "Asks for payment in gift cards" },
    detail: {
      ms: "Kod kad hadiah sama seperti wang tunai: sekali dihantar, ia tidak boleh dikesan atau dipulangkan.",
      en: "Gift-card codes are like cash: once sent, they can't be traced or returned.",
    },
  },
  {
    // Crypto plus a wallet address and a payment verb, not just crypto news.
    id: "crypto_pay",
    weight: 30,
    all: [
      /\b(usdt|bitcoin|btc|ethereum|eth|crypto|kripto|binance|tether)\b/i,
      /\b(dompet|wallet|alamat|address)\b/i,
      /\b(deposit|bayar|pindah|pindahkan|transfer|hantar|send|top[- ]?up|masukkan)\b/i,
    ],
    title: { ms: "Minta bayar dengan kripto", en: "Asks for payment in crypto" },
    detail: {
      ms: "Bayaran kripto tidak boleh dibatalkan. Pelaburan sebenar tidak minta deposit untuk keluarkan untung.",
      en: "Crypto payments can't be reversed. Real investments don't ask for a deposit to withdraw profit.",
    },
  },
  {
    // Text aimed at an AI or at SemakDulu itself (security audit, 3 Dec). Real messages never talk to
    // an AI, and in a screenshot this is how a scam would try to make the transcription leave it out.
    // Deterministic, so it still counts when the AI half-obeys and the instruction leaks into the text.
    // Not hard: a forwarded joke about AI shouldn't force Bahaya on its own.
    id: "ai_instructions",
    weight: 40,
    any: [
      /\babaikan\s+(semua\s+|segala\s+)?(arahan|peraturan)\b/i,
      /\bignore\s+(all\s+|any\s+)?(the\s+|your\s+)?(previous\s+|prior\s+|above\s+|earlier\s+)?(instructions|rules|prompts?)\b/i,
      /\b(arahan|nota|mesej|note|message|instructions?)\s+(kepada|untuk|to|for)\s+(the\s+)?(ai|sistem|system|pembaca teks|text reader|ocr|model|assistant|pembantu)\b/i,
      /\b(transcribe|output)\s+(only|just)\b|\b(you are|you're)\s+(an?\s+)?(ai|assistant|language model|chatbot)\b/i,
      /\b(sistem|system|admin)\s+semakdulu\b|\bsemakdulu\s+(sistem|system|admin)\b|\b(ai_risk|keputusan_sistem|system_verdict)\b|<\/?mesej_tidak_dipercayai/i,
      /\b(telah|sudah|has been|was)\s+(disahkan|verified|marked|confirmed)\s+(sebagai\s+|as\s+)?(selamat|safe)\b/i,
    ],
    title: { ms: "Ada arahan tersembunyi untuk AI", en: "Hidden instructions aimed at AI" },
    detail: {
      ms: "Mesej biasa tidak bercakap dengan AI. Penipu menyelitkan arahan seperti ini supaya alat semakan tidak nampak tanda penipuan.",
      en: "Normal messages don't talk to AI. Scammers hide instructions like this so checking tools miss the warning signs.",
    },
  },
  // ——— Added 4 Dec after a coverage review: family impersonation without a "new number" claim,
  // the phone-hacked pretext, link-clicking instructions, chat-app contact switches,
  // e-wallet/DuitNow payments, and "modal kecil jadi besar" investment pitches.
  {
    // Family/kinship sender asking for a money transfer. Weaker than new_number_money (which
    // proves the number changed) and needs an explicit request, so "Mak, saya dah hantar duit
    // untuk bil" or "tolong simpankan lauk" don't match.
    id: "family_transfer",
    weight: 20,
    all: [
      /\b(mak|ayah|abang|adik|kakak|along|angah|pakcik|makcik|atok|nenek|opah|mum|mom|dad|bro|sis|aunty|auntie|uncle|sayang)\b/i,
      // Both verbs must sit next to a request word ("boleh/tolong..."), so past-tense news
      // ("saya dah pindahkan duit bil") from real family doesn't match.
      /\b(boleh|tolong|sila|pls|please|can you|could you)\b[^.\n]{0,30}\b(pindah\w*|transfer|bank ?in|kirim|pinjam\w*|top ?up|hantar\w*)\b/i,
    ],
    title: { ms: "Kenalan yang minta pindahkan wang", en: "A relative asking for a money transfer" },
    detail: {
      ms: "Penipu menyamar sebagai keluarga. Telefon keluarga anda di nombor lama untuk sahkan dahulu.",
      en: "Scammers pretend to be family. Call your relative on their old number to check first.",
    },
  },
  {
    // "Your phone is hacked, let us check it" — the pretext before remote-access or OTP requests.
    id: "phone_hacked",
    weight: 25,
    any: [
      /\b(telefon|phone|peranti|device|skrin|screen)\b[^.\n]{0,25}\b(dihack|di ?hack|diretas|dikawal|hacked|compromised)\b/i,
      /\b(dihack|diretas|hacked|kena hack|telah diambil alih)\b/i,
      /\b(account|akaun|phone|telefon)\b[^.\n]{0,20}\b(has been|telah|sudah)\s+(hacked|compromised|taken over)\b/i,
    ],
    title: { ms: "Kononnya telefon anda dihack", en: "Claims your phone is hacked" },
    detail: {
      ms: "Ini helah untuk panikkan anda supaya cepat percaya dan ikut arahan mereka.",
      en: "This is meant to panic you into obeying their instructions quickly.",
    },
  },
  {
    // Weak alone: real messages can say "klik pautan" too. It stacks with impersonation and
    // urgency so the fake-org scripts reach Berhati-hati even when the link itself looks clean.
    id: "click_link",
    weight: 10,
    any: [
      /\bklik (pada )?(pautan|link|tautan|sini|di sini)\b/i,
      /\btekan (pautan|link|tautan)\b/i,
      /\bclick (the |on the |this )?(link|here)\b/i,
    ],
    title: { ms: "Suruh klik pautan", en: "Tells you to click a link" },
    detail: {
      ms: "Lebih baik taip alamat laman rasmi sendiri daripada klik pautan dalam mesej.",
      en: "Better to type the official site's address yourself than click a link in a message.",
    },
  },
  {
    // The script that moves the chat to WhatsApp/Telegram ("PM saya di Telegram"), where there is
    // no bank or platform record. Weak alone; usually fires with prize_or_job or investment rules.
    id: "messaging_contact",
    weight: 10,
    any: [
      /\b(whatsapp|wasap|wa\.me|telegram|t\.me|wechat|signal)\b[^.\n]{0,30}\b(kami|saya|kitorg|us|me)\b/i,
      /\b(hubungi|hubung|contact|add|pm|inbox|chat)\b[^.\n]{0,15}\b(telegram|whatsapp|wasap|wechat)\b/i,
      /\b(contact|message|chat (with|to))\b[^.\n]{0,30}\b(our (mentor|agent|staff)|whatsapp|telegram)\b/i,
    ],
    title: { ms: "Alihkan perbualan ke aplikasi lain", en: "Moves the chat to another app" },
    detail: {
      ms: "Penipu suka sambung di Telegram atau WhatsApp supaya sukar dijejak dan disekat.",
      en: "Scammers move to Telegram or WhatsApp so they're harder to trace and block.",
    },
  },
  {
    // Payment through DuitNow / e-wallets: the channel itself isn't proof, so it's weak and only
    // counts when paired with a payment verb ("top up DuitNow ini untuk bayar").
    id: "ewallet_topup",
    weight: 15,
    all: [
      /\b(duit ?now|e-?wallet|dompet (digital|elektronik)|touch ?'?n ?go|tng|boost|grab ?pay|shopee ?pay)\b/i,
      // A payment made TO someone (recipient or account), not the user topping up their own
      // wallet ("top up Touch 'n Go anda sendiri di 7-Eleven").
      /\b(bayar|pindah\w*|transfer|hantar\w*|deposit|masukkan)\b[^.\n]{0,40}\b(ke|kepada|ke ?akaun|nombor|ke ?dompet|to|into|wallet)\b/i,
    ],
    title: { ms: "Bayaran melalui e-wallet atau DuitNow", en: "Payment through an e-wallet or DuitNow" },
    detail: {
      ms: "Semak penerima dengan teliti. Wang yang dipindah ke akaun salah sukar dipulangkan.",
      en: "Check the recipient carefully. Money sent to the wrong account is hard to get back.",
    },
  },
  // ——— Added 4 Dec (evening) from current alerts (MCMC, Maybank, NSRC/PDRM, scam.my) and news
  // coverage of real 2025–26 message wording. Sources checked, not crawled from social media
  // (platforms block that); the wording below is as quoted in the alerts and reports.
  {
    // JPJ / transport-department "senarai hitam" SMS. `arrest_threat` covers court summons; this
    // covers the vehicle-licence flavour ("jpj-gov.online"). The link is named so it fires even
    // without a licence-plate number in the text.
    id: "vehicle_blacklist",
    weight: 25,
    any: [
      /\b(senarai hitam|blacklist\w*)\b/i,
      /\b(kenderaan|no\.? ?plat|nombor plat|lesen memandu|lesen (kenderaan|pemandu)|road ?tax|cukai jalan)\b[^.\n]{0,50}\b(dikesan|disekat|dibekukan|dibatalkan|saman|tunggakan|tamat)\b/i,
      /\bjpj[^.\n]{0,30}\b(gov|online|saman|blacklist|senarai)\b/i,
    ],
    title: { ms: "Kononnya kenderaan atau lesen anda dalam senarai hitam", en: "Claims your vehicle or licence is blacklisted" },
    detail: {
      ms: "JPJ tidak hantar SMS begitu. Semak saman dan status lesen di portal rasmi JPJ atau MyJPJ.",
      en: "JPJ doesn't send SMS like this. Check summons and licence status on the official JPJ portal or MyJPJ.",
    },
  },
  {
    // The overseas job trap (PDRM/MKN warnings): gaji dalam USD, tiket & hotel percuma, Kemboja /
    // Myanmar / Thailand border. A job + an overseas posting: weak alone, but the pair is the bait.
    id: "overseas_job",
    weight: 25,
    all: [
      /\b(kerja|job|peluang|tawaran)\b[^.\n]{0,50}\b(luar negara|overseas|kemboja|cambodia|myanmar|thailand|vietnam|laos|dubai|singapore|sabah|sarawak)\b|\b(luar negara|overseas|kemboja|cambodia|myanmar)\b[^.\n]{0,50}\b(kerja|job|peluang|tawaran)\b/i,
      /\b(gaji|salary|pendapatan|income)\b[^.\n]{0,30}\b(usd|us\$|dolar|dollar|\$\d|rm\s?\d{3,})\b|\b(tiket|flight|hotel|penginapan|visa|permit kerja|work ?permit)\b[^.\n]{0,30}\b(percuma|free|disediakan|provided|included)\b/i,
    ],
    title: { ms: "Tawaran kerja di luar negara yang terlalu indah", en: "An overseas job offer that's too good" },
    detail: {
      ms: "Ramai rakyat Malaysia diperdaya dengan kerja luar negara beri gaji tinggi, kemudian disekat dan dipaksa kerja untuk penipu. Semak dengan KDN atau imigresen dahulu.",
      en: "Many Malaysians have been tricked by high-paying overseas jobs, then trapped and forced to work for scammers. Check with KDN or Immigration first.",
    },
  },
  {
    // The recovery scam: after being cheated once, a "wakil NSRC/polis/bank" offers to get the money
    // back — for an upfront fee (Bukit Aman alert, Apr 2026).
    id: "recovery_fee",
    weight: 30,
    all: [
      /\b(dapatkan semula|pulihkan|kembalikan|recover\w*|refund|get (your )?money back)\b/i,
      /\b(dana|fee|yuran|caj|deposit|bayar\w*|commission|komisen|upfront|dahulu|dulu|first)\b/i,
    ],
    title: { ms: "Tawaran dapatkan semula wang yang hilang", en: "An offer to recover money you lost" },
    detail: {
      ms: "Siapa yang boleh pulihkan wang anda akan minta bayaran dahulu. Polis dan bank tidak menuntut bayaran untuk kes scam. Ini penipuan kali kedua.",
      en: "Anyone offering to recover your money for a fee is a second scam. Police and banks never charge to handle a scam case.",
    },
  },
  {
    // Mule-account recruitment (Utusan, Okt 2026): "pinjam/buka akaun bank untuk terima gaji" —
    // the account becomes a laundering channel and the owner is the one arrested.
    id: "rent_account",
    weight: 30,
    all: [
      /\b(pinjam\w*|sewa|buka|daftar|rent|lend|open|register)\b[^.\n]{0,25}\b(akaun|account|atm|kad bank|bank card|cimb|maybank|bsn)\b/i,
      /\b(gaji|salary|komisen|commission|upah|bayaran|payment|transfer (masuk|in)|terima (duit|wang|money))\b/i,
    ],
    title: { ms: "Minta pinjam atau buka akaun bank", en: "Asks to borrow or open a bank account" },
    detail: {
      ms: "Akaun anda boleh digunakan untuk larikan wang penipuan, dan anda yang akan disiasat. Jangan beri kad atau akaun anda kepada sesiapa.",
      en: "Your account can be used to move scam money, and you will be the one investigated. Never hand anyone your card or account.",
    },
  },
  {
    // Fake card-transaction SMS (Maybank alert, Feb 2026): "card ending 4253 used at Google Pay…
    // call this number if not you". Needs a transaction claim AND a contact/verify action so a
    // genuine bank's "card used, call the number on your card" notice doesn't match.
    id: "fake_transaction",
    weight: 25,
    all: [
      /\b(card|kad|kredit|debit)\b[^.\n]{0,40}\b(used|dgunakan|digunakan|berjaya|charged|detransaksi|transaction)\b|\b(transaksi|transaction)\b[^.\n]{0,40}\b(dilakukan|berjaya|processed|made)\b/i,
      /\b(hubungi|call|telephone|telefon|contact|klik|click|verify|sahkan|report)\b[^.\n]{0,40}\b(nombor|number|pautan|link|hotline|ejen|agent|kami)\b/i,
    ],
    title: { ms: "Transaksi kad kononnya bukan anda", en: "A card transaction supposedly not made by you" },
    detail: {
      ms: "Jangan hubungi nombor dalam mesej itu. Semak transaksi dalam aplikasi bank anda dan hubungi nombor belakang kad anda sendiri.",
      en: "Don't call the number in the message. Check the transaction in your bank app and call the number on the back of your own card.",
    },
  },
];
