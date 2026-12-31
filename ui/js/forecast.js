/*
 * The saved forecast, read for this very hour (item 64, 24 December 2026).
 *
 * The last forecast is kept on the Kindle (kv weather/last), so Home, Today,
 * the Wall, the standby clock and Weather have one without Wi-Fi. But they
 * showed it as it was when it came: yesterday's temperature, high and low
 * stood there as today's, and yesterday's six o'clock was "Now". The forecast
 * holds a whole week of hours, so what it says about this hour is known.
 *
 *   KOS.forecast.at(f)      the forecast f for now, or null when it says
 *                           nothing about now any more (it is a week old)
 *   KOS.forecast.now()      the same for your city's saved forecast
 *   KOS.forecast.watch(el, fn)
 *                           fn(forecast or null) at once, and again whenever
 *                           what it says changes: the hour turned, or a newer
 *                           one came. As long as el is on the page a newer one
 *                           is asked for every half hour. fn(…, true) when the
 *                           asking failed.
 *   KOS.forecast.day(f, '2026-12-26')
 *                           that whole day of it, hour by hour
 *   KOS.forecast.sky(code)  {icon, text} of a WMO weather code
 */
(function (KOS) {
  'use strict';
  var U = KOS.util, HOUR = 3600000, EVERY = 31 * 60000, AGAIN = 5 * 60000; // (kosd keeps an answer for 30 minutes)

  // as the kernel does (wmo in weather.go): the hours carry only the code
  function sky(code) {
    if (code === 0) return { icon: 'sun', text: 'Clear' };
    if (code <= 2) return { icon: 'cloud-sun', text: 'Partly cloudy' };
    if (code === 3) return { icon: 'cloud', text: 'Overcast' };
    if (code === 45 || code === 48) return { icon: 'fog', text: 'Fog' };
    if (code >= 51 && code <= 57) return { icon: 'drizzle', text: 'Drizzle' };
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { icon: 'rain', text: 'Rain' };
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { icon: 'snow', text: 'Snow' };
    if (code >= 95) return { icon: 'storm', text: 'Thunderstorm' };
    return { icon: 'cloud', text: '—' };
  }

  // the time there, as the forecast writes it: "2026-12-24T09:41" (by the
  // place's own clock; one saved before it carried its zone goes by yours)
  function stamp(f) {
    var d, p = U.pad;
    if (typeof f.offset !== 'number') {
      d = KOS.time.now();
      return U.ymd(d) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
    }
    d = new Date(Date.now() + f.offset * 1000);
    return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) + 'T' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
  }

  // is it dark at t? by that day's own sunrise and sunset
  function night(f, t) {
    var d = (f.daily || []).filter(function (x) { return x.date === t.slice(0, 10); })[0];
    return !!(d && d.sunrise && d.sunset && (t < d.sunrise || t >= d.sunset));
  }

  function known(v) { return typeof v === 'number'; } // (0 is a figure too; an older forecast has none)

  // in the units of Settings, also when they were changed without Wi-Fi
  function inYours(f) {
    var out = U.extend({}, f), want = KOS.settings.get('units') === 'imperial' ? 'imperial' : 'metric', F = want === 'imperial';
    if ((f.units || 'metric') === want) return out;
    function deg(v) { return F ? v * 9 / 5 + 32 : (v - 32) * 5 / 9; }
    function by(v, metric) { return F ? v / metric : v * metric; }
    out.units = want;
    out.temp = deg(f.temp); out.feels = deg(f.feels); out.wind = by(f.wind, 1.609344);
    out.hourly = (f.hourly || []).map(function (x) {
      var y = U.extend({}, x, { temp: deg(x.temp) });
      if (known(x.feels)) y.feels = deg(x.feels);
      if (known(x.wind)) y.wind = by(x.wind, 1.609344);
      if (known(x.gust)) y.gust = by(x.gust, 1.609344);
      if (known(x.wet)) y.wet = by(x.wet, 25.4);
      return y;
    });
    out.daily = (f.daily || []).map(function (d) { return U.extend({}, d, { min: deg(d.min), max: deg(d.max) }); });
    return out;
  }

  function at(f) {
    if (!f || typeof f !== 'object' || f.temp === undefined || f.temp === null) return null;
    var t = stamp(f), hour = t.slice(0, 13), out = inYours(f), age = Date.now() - (f.updated || 0) * 1000, h, s;
    out.daily = (out.daily || []).filter(function (d) { return !d.date || d.date >= t.slice(0, 10); });
    out.hourly = (out.hourly || []).filter(function (x) { return String(x.time).slice(0, 13) >= hour; });
    if (f.daily && f.daily.length && !out.daily.length) return null;
    // fresh: what was measured beats what was forecast for the hour
    if (!f.updated || age < HOUR) return out;
    h = out.hourly[0];
    if (!h || h.time.slice(0, 13) !== hour) return null;
    s = sky(h.code);
    out.temp = h.temp; out.code = h.code; out.icon = s.icon; out.text = s.text; out.isDay = !night(f, t);
    // (an older KindleOS kept no such figures by the hour: then the page leaves
    // them out, they were of the hour the forecast came)
    if (known(h.feels) && known(h.wind) && known(h.hum)) { out.feels = h.feels; out.wind = h.wind; out.humidity = h.hum; }
    else out.old = true;
    return out;
  }

  // One whole day of it: {date, day, hours, now}, in your units. now is the hour
  // it is there ("2026-12-25T14"), so what has passed can be told from what comes.
  function day(f, date) {
    var g = inYours(f), t = stamp(f);
    return { date: date, now: t.slice(0, 13), today: t.slice(0, 10), units: g.units,
      day: (g.daily || []).filter(function (d) { return d.date === date; })[0] || null,
      hours: (g.hourly || []).filter(function (x) { return String(x.time).slice(0, 10) === date; }) };
  }

  // your city's: not the one of the city before it
  function now() {
    var f = KOS.kv('weather').peek('last'), name = (KOS.settings.get('location') || {}).name;
    return !KOS.city() || (f && f.place && name && f.place !== name) ? null : at(f);
  }

  var eyes = [], asked = 0, failed = false, busy = false, told = '';
  function says(f) { return f ? JSON.stringify([f.updated, f.place, f.units, f.temp, f.text, f.icon, f.isDay, f.daily[0], f.hourly[0] && f.hourly[0].time]) : ''; }
  // Is anybody watching who is on the screen? (whose page lies under another one is kept: petaround.js does the same)
  function look() {
    var on = false;
    eyes = eyes.filter(function (e) { return document.body.contains(e.el) || KOS.shell.holds(e.el) || (!e.seen && Date.now() - e.born < 60000); });
    U.each(eyes, function (e) { if (document.body.contains(e.el)) on = e.seen = true; });
    return on;
  }
  function tell() {
    var f = now(), s = says(f);
    U.each(eyes.slice(), function (e) {
      if (e.last === s && (f || e.failed === failed) || e.seen && !document.body.contains(e.el)) return; // nothing to redraw, or not now
      e.last = s; e.failed = failed;
      try { e.fn(f, failed); } catch (x) {}
    });
  }
  function ask() {
    if (busy) return;
    busy = true; asked = Date.now();
    KOS.get('/api/weather', function (err, f) {
      busy = false;
      failed = !!err || !f || typeof f !== 'object';
      if (!failed && JSON.stringify(f) !== JSON.stringify(KOS.kv('weather').peek('last', null))) KOS.kv('weather').put('last', f);
      if (look()) tell();
    });
  }
  function due() { var a = Date.now() - asked; return a < 0 || a >= (failed ? AGAIN : EVERY); }
  function tick() {
    if (!look()) return;
    if (KOS.city() && due()) ask();
    tell();
  }

  KOS.forecast = {
    at: at, now: now, day: day, sky: sky, night: night,
    watch: function (el, fn) {
      var e = { el: el, fn: fn, seen: false, born: Date.now() }, f = now();
      e.last = says(f); e.failed = failed = false;
      eyes.push(e);
      fn(f, false);
      ask();
    }
  };
  KOS.time.everyMinute(tick);
  KOS.events.on('shown', tick); // (another page is on the screen: it may have been covered since)
})(window.KOS);
