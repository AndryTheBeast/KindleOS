/*
 * KOS.money: the currencies' names and the last exchange rates (GET /api/rates,
 * kernel/rates.go). The rates are kept here too (kv calculator/rates), so a sum typed as
 * "20 usd in eur" is answered at once and with Wi‑Fi off.
 *
 *   NAMES {EUR: 'Euro', …}      now() → {rates: {USD: 1.07, …}, base, date, source, at} or null
 *   load(cb(err, rates), fresh) the kernel's copy, then newer ones when it is old
 *   event "newRates"            they came by themselves (back online)
 *   when(r)                     "23 December", the rates' own day
 */
(function (KOS) {
  'use strict';
  var NAMES = {
    EUR: 'Euro', USD: 'US dollar', GBP: 'British pound', CHF: 'Swiss franc', JPY: 'Japanese yen', CNY: 'Chinese yuan', AUD: 'Australian dollar', CAD: 'Canadian dollar',
    AED: 'UAE dirham', AFN: 'Afghan afghani', ALL: 'Albanian lek', AMD: 'Armenian dram', ANG: 'Antillean guilder', AOA: 'Angolan kwanza', ARS: 'Argentine peso', AWG: 'Aruban florin',
    AZN: 'Azerbaijani manat', BAM: 'Bosnian mark', BBD: 'Barbadian dollar', BDT: 'Bangladeshi taka', BGN: 'Bulgarian lev', BHD: 'Bahraini dinar', BIF: 'Burundian franc',
    BMD: 'Bermudian dollar', BND: 'Brunei dollar', BOB: 'Bolivian boliviano', BRL: 'Brazilian real', BSD: 'Bahamian dollar', BTN: 'Bhutanese ngultrum', BWP: 'Botswana pula',
    BYN: 'Belarusian rouble', BZD: 'Belize dollar', CDF: 'Congolese franc', CLP: 'Chilean peso', COP: 'Colombian peso', CRC: 'Costa Rican colón', CUP: 'Cuban peso',
    CVE: 'Cape Verdean escudo', CZK: 'Czech koruna', DJF: 'Djiboutian franc', DKK: 'Danish krone', DOP: 'Dominican peso', DZD: 'Algerian dinar', EGP: 'Egyptian pound',
    ERN: 'Eritrean nakfa', ETB: 'Ethiopian birr', FJD: 'Fijian dollar', FKP: 'Falkland pound', FOK: 'Faroese króna', GEL: 'Georgian lari', GGP: 'Guernsey pound', GHS: 'Ghanaian cedi',
    GIP: 'Gibraltar pound', GMD: 'Gambian dalasi', GNF: 'Guinean franc', GTQ: 'Guatemalan quetzal', GYD: 'Guyanese dollar', HKD: 'Hong Kong dollar', HNL: 'Honduran lempira',
    HTG: 'Haitian gourde', HUF: 'Hungarian forint', IDR: 'Indonesian rupiah', ILS: 'Israeli shekel', IMP: 'Manx pound', INR: 'Indian rupee', IQD: 'Iraqi dinar', IRR: 'Iranian rial',
    ISK: 'Icelandic króna', JEP: 'Jersey pound', JMD: 'Jamaican dollar', JOD: 'Jordanian dinar', KES: 'Kenyan shilling', KGS: 'Kyrgyz som', KHR: 'Cambodian riel', KID: 'Kiribati dollar',
    KMF: 'Comorian franc', KRW: 'South Korean won', KWD: 'Kuwaiti dinar', KYD: 'Cayman dollar', KZT: 'Kazakh tenge', LAK: 'Lao kip', LBP: 'Lebanese pound', LKR: 'Sri Lankan rupee',
    LRD: 'Liberian dollar', LSL: 'Lesotho loti', LYD: 'Libyan dinar', MAD: 'Moroccan dirham', MDL: 'Moldovan leu', MGA: 'Malagasy ariary', MKD: 'Macedonian denar', MMK: 'Burmese kyat',
    MNT: 'Mongolian tögrög', MOP: 'Macanese pataca', MRU: 'Mauritanian ouguiya', MUR: 'Mauritian rupee', MVR: 'Maldivian rufiyaa', MWK: 'Malawian kwacha', MXN: 'Mexican peso',
    MYR: 'Malaysian ringgit', MZN: 'Mozambican metical', NAD: 'Namibian dollar', NGN: 'Nigerian naira', NIO: 'Nicaraguan córdoba', NOK: 'Norwegian krone', NPR: 'Nepalese rupee',
    NZD: 'New Zealand dollar', OMR: 'Omani rial', PAB: 'Panamanian balboa', PEN: 'Peruvian sol', PGK: 'Papuan kina', PHP: 'Philippine peso', PKR: 'Pakistani rupee', PLN: 'Polish złoty',
    PYG: 'Paraguayan guaraní', QAR: 'Qatari riyal', RON: 'Romanian leu', RSD: 'Serbian dinar', RUB: 'Russian rouble', RWF: 'Rwandan franc', SAR: 'Saudi riyal', SBD: 'Solomon dollar',
    SCR: 'Seychelles rupee', SDG: 'Sudanese pound', SEK: 'Swedish krona', SGD: 'Singapore dollar', SHP: 'Saint Helena pound', SLE: 'Sierra Leonean leone', SOS: 'Somali shilling',
    SRD: 'Surinamese dollar', SSP: 'South Sudanese pound', STN: 'São Tomé dobra', SYP: 'Syrian pound', SZL: 'Swazi lilangeni', THB: 'Thai baht', TJS: 'Tajik somoni', TMT: 'Turkmen manat',
    TND: 'Tunisian dinar', TOP: 'Tongan paʻanga', TRY: 'Turkish lira', TTD: 'Trinidad dollar', TVD: 'Tuvaluan dollar', TWD: 'Taiwan dollar', TZS: 'Tanzanian shilling', UAH: 'Ukrainian hryvnia',
    UGX: 'Ugandan shilling', UYU: 'Uruguayan peso', UZS: 'Uzbek som', VES: 'Venezuelan bolívar', VND: 'Vietnamese đồng', VUV: 'Vanuatu vatu', WST: 'Samoan tālā', XAF: 'Central African franc',
    XCD: 'East Caribbean dollar', XCG: 'Caribbean guilder', XOF: 'West African franc', XPF: 'Pacific franc', YER: 'Yemeni rial', ZAR: 'South African rand', ZMW: 'Zambian kwacha', ZWG: 'Zimbabwe gold'
  };
  // what people write instead of the code (the names above are read as well)
  var ALSO = { '€': 'EUR', euros: 'EUR', '$': 'USD', dollar: 'USD', dollars: 'USD', 'us$': 'USD', buck: 'USD', '£': 'GBP', pound: 'GBP', sterling: 'GBP', quid: 'GBP', '¥': 'JPY', yen: 'JPY', yuan: 'CNY', renminbi: 'CNY',
    franc: 'CHF', krona: 'SEK', zloty: 'PLN', lira: 'TRY', '₺': 'TRY', rupee: 'INR', '₹': 'INR', won: 'KRW', '₩': 'KRW', rouble: 'RUB', ruble: 'RUB', '₽': 'RUB', real: 'BRL', shekel: 'ILS', '₪': 'ILS', hryvnia: 'UAH', '₴': 'UAH', forint: 'HUF', koruna: 'CZK', leu: 'RON', rand: 'ZAR', baht: 'THB' };

  // whole: a copy with rates in it that are numbers above 0
  function good(r) {
    if (!r || typeof r !== 'object' || !r.rates || typeof r.rates !== 'object' || !r.rates[r.base]) return null;
    for (var c in r.rates) if (typeof r.rates[c] !== 'number' || !(r.rates[c] > 0)) return null;
    return r;
  }
  function now() { return good(KOS.kv('calculator').peek('rates', null)); }
  function keep(r) { var k = now(); if (!k || k.at !== r.at) KOS.kv('calculator').put('rates', r); }
  function load(cb, fresh) {
    KOS.get('/api/rates' + (fresh ? '?fresh=1' : ''), function (err, r) {
      r = err ? null : good(r);
      if (r) keep(r);
      cb(r ? null : err || new Error('Those rates can’t be read.'), r || now());
      if (r && r.old && !fresh) load(function (e2, newer) { if (!e2) cb(null, newer); }, true);
    });
  }
  // the Kindle came back online and found newer ones by itself
  KOS.events.on('rates', function (r) { if ((r = good(r))) { keep(r); KOS.events.emit('newRates', r); } });
  // the code somebody means: usd, US dollar, dollars, $
  function code(name) {
    var s = String(name || '').replace(/^\s+|\s+$/g, ''), up = s.toUpperCase(), low = s.toLowerCase();
    if (NAMES.hasOwnProperty(up)) return up;
    if (ALSO.hasOwnProperty(low)) return ALSO[low];
    for (var c in NAMES) { var n = NAMES[c].toLowerCase(); if (n === low || n + 's' === low) return c; }
    return ALSO.hasOwnProperty(low.replace(/s$/, '')) ? ALSO[low.replace(/s$/, '')] : '';
  }
  // how many of b one a is; 0 when there is no rate for one of them
  function rate(a, b, r) {
    r = r || now();
    return r && r.rates[a] && r.rates[b] ? r.rates[b] / r.rates[a] : 0;
  }
  // to the cent, or to the whole yen; the very small with what counts in them
  var WHOLE = /^(BIF|CLP|DJF|GNF|ISK|JPY|KMF|KRW|PYG|RWF|UGX|VND|VUV|XAF|XOF|XPF)$/;
  function places(c) { return WHOLE.test(c) ? 0 : 2; }
  function round(v, c) { var k = Math.pow(10, places(c)); return Math.abs(v) < 5 / k ? v : Math.round(v * k) / k; }
  function text(v, c) {
    var a = Math.abs(v), s = a && a < 10 / Math.pow(10, places(c)) ? KOS.maths.fmt(v, 3) : a >= 1e13 ? KOS.maths.fmt(v, 10) : a.toFixed(places(c));
    return (v < 0 && s.charAt(0) !== '−' ? '−' : '') + s;
  }
  function when(r) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(r && r.date || ''), MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    return m && MONTHS[+m[2] - 1] ? +m[3] + ' ' + MONTHS[+m[2] - 1] + (+m[1] === new Date().getFullYear() ? '' : ' ' + m[1]) : 'an unknown day';
  }

  KOS.money = { NAMES: NAMES, now: now, load: load, code: code, rate: rate, text: text, round: round, when: when };
})(window.KOS);
