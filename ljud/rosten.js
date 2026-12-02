/* Röst från Shipholm: färdiga MP3-filer i /ljud, med webbläsarens röst som reserv.
 *
 * ljud/lines.js fyller window.__ROST = { "exakt mening": "filnamn" }.
 * speak()-funktionen i appen frågar först __rost(text) och hoppar över
 * den inspelade mp3-filen när den finns (annars är appen tyst).
 *
 *   window.__rost(text)      -> true om en fil spelades
 *   window.__rost(text, true) -> samma (nu finns kvar för gamla anrop)
 *   window.__rostStopp()      -> stoppar pågående fil
 *   window.__rostFinns(text)  -> true om texten har en fil
 *
 * Kö: en mening som appen startar själv (en timer, nästa steg i spelet) medan
 * en annan spelas väntar tills den är slut – så klipps ingen mening av.
 * Den första meningen som sägs inifrån ett tryck tar över direkt och tömmer
 * kön, liksom __rostStopp().
 */
(function () {
  var ROST = (window.__ROST = window.__ROST || {});
  var inne = null, senast = 0;

  function stopp() {
    if (inne) {
      try { inne.pause(); } catch (e) {}
      try { inne.currentTime = 0; } catch (e) {}
      inne = null;
    }
  }
  window.__rostStopp = function () { ko = []; stopp(); };

  /* ---- kön ---- */
  var ko = [], koVakt = null, tryckNu = null;
  /* sägs meningen inifrån ett tryck (eller en tangent) just nu? då: det trycket */
  function franTryck() {
    var e = window.event;
    return e && e.isTrusted && /^(pointer|mouse|touch|key|click|dblclick)/.test(e.type) ? e : null;
  }
  function spelar() { return !!(inne && !inne.paused && !inne.ended); }
  function nasta() {
    if (!ko.length || spelar()) return;
    starta(ko.shift());
  }
  /* reserv om 'ended' aldrig kommer (nekad, fel, avbruten) */
  function vakta() {
    if (koVakt) return;
    koVakt = setInterval(function () {
      if (!ko.length) { clearInterval(koVakt); koVakt = null; return; }
      nasta();
    }, 400);
  }
  window.__rostFinns = function (text) { return !!(text && ROST[text.trim()]); };

  window.__rost = function (text, nu) {
    if (!text || !ROST[String(text).trim()]) return false;
    var e = franTryck();
    /* barnets tryck tar över direkt; en andra mening från samma tryck får vänta */
    if (e && e !== tryckNu) { tryckNu = e; ko = []; return starta(text); }
    if (spelar() || ko.length) { ko.push(String(text)); vakta(); return true; }
    return starta(text);
  };

  function starta(text) {
    var id = ROST[String(text).trim()];
    if (!id) return false;
    stopp(); /* en röst i taget – annars pratar två filer i munnen på varandra */
    try {
      var a = new Audio('ljud/' + id + '.mp3');
      a.preload = 'auto';
      a.addEventListener('ended', function () { if (inne === a) nasta(); });
      inne = a;
      senast = Date.now();
      var p = a.play();
      if (p && p.catch) p.catch(function () { /* tyst: ljud kräver ett tryck först */ if (inne === a) { inne = null; nasta(); } });
      return true;
    } catch (e) {
      return false;
    }
  }

  /* Ett tryck på sidan låser upp ljudet i iOS/Safari: spela en tyst fil en gång. */
  function ljudStart() {
    try {
      var a = new Audio('ljud/' + (window.__ROST_TYST || Object.keys(ROST)[0] && ROST[Object.keys(ROST)[0]] || '') + '.mp3');
      a.volume = 0;
      var p = a.play();
      if (p && p.catch) p.catch(function () {});
      setTimeout(function () { try { a.pause(); } catch (e) {} }, 60);
    } catch (e) {}
    window.removeEventListener('pointerdown', ljudStart);
  }
  window.addEventListener('pointerdown', ljudStart, { once: true });
})();