(function () {
  "use strict";
  var KEY = "oak.v2";
  var view = document.getElementById("view"), title = document.getElementById("title");
  var bellBtn = document.getElementById("bellBtn"), addBtn = document.getElementById("addBtn");
  var MODE = { BUS: "Buss", TRAM: "Tramm", TROLLEYBUS: "Troll", RAIL: "Rong", WALK: "Jalutus", FERRY: "Praam" };
  var DAYS = ["P", "E", "T", "K", "N", "R", "L"];
  var ICON = {
    bell: '<svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10 21a2 2 0 0 0 4 0"/></svg>',
    chev: '<svg class="chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>'
  };
  var state = load(), cache = {}, openId = state.routes[0] && state.routes[0].id;

  function load() {
    try { var s = JSON.parse(localStorage.getItem(KEY)); if (s && s.routes) return s; } catch (e) {}
    return { routes: [], notes: [], sent: {}, seen: 0 };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  function esc(t) { var d = document.createElement("div"); d.textContent = t == null ? "" : t; return d.innerHTML; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function hm(ms) { var d = new Date(ms); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function chipCls(m) { return m === "TRAM" ? "tramm" : "buss"; }

  /* kõige lähem sihtaeg: täna või järgmine valitud nädalapäev */
  function nextTarget(r) {
    var p = r.arrive.split(":"), now = new Date();
    for (var i = 0; i < 8; i++) {
      var t = new Date(now); t.setDate(now.getDate() + i); t.setHours(+p[0], +p[1], 0, 0);
      if (t > now && r.days.indexOf(t.getDay()) > -1) return t;
    }
    return null;
  }

  function refresh(r) {
    var target = nextTarget(r);
    if (!target) { cache[r.id] = { error: "Vali vähemalt üks nädalapäev." }; return Promise.resolve(); }
    cache[r.id] = { loading: true, target: target };
    return API.plan(r.from, r.to, target).then(function (its) {
      var now = Date.now();
      var ok = its.filter(function (it) {
        return it.startTime > now && it.legs.every(function (l) {
          return l.mode === "WALK" || r.modes.indexOf(l.mode) > -1 || (l.mode === "TROLLEYBUS" && r.modes.indexOf("BUS") > -1);
        });
      }).sort(function (a, b) { return b.startTime - a.startTime; }).slice(0, 3);
      var first = ok[0] && ok[0].legs.filter(function (l) { return l.mode !== "WALK"; })[0];
      var sid = first && first.from.stop && first.from.stop.gtfsId;
      var entry = { its: ok, target: target, at: Date.now(), board: null };
      cache[r.id] = entry; state.last = state.last || {};
      if (!sid) { state.last[r.id] = entry; save(); return; }
      return API.departures(sid).then(function (b) { entry.board = { name: first.from.name, list: b }; })
        .catch(function () {}).then(function () { state.last[r.id] = entry; save(); });
    }).catch(function (e) {
      var l = state.last && state.last[r.id];
      cache[r.id] = l ? Object.assign({}, l, { target: new Date(l.target), error: "Ühendus puudub. Näitan viimaseid andmeid kell " + hm(l.at) + "." })
                      : { error: e.message || "Päring ebaõnnestus", target: target };
    });
  }

  /* ---------- avaleht ---------- */
  function itinHtml(it) {
    var transit = it.legs.filter(function (l) { return l.mode !== "WALK"; });
    var mins = Math.max(0, Math.round((it.startTime - Date.now()) / 60000));
    var first = transit[0];
    var h = '<div class="dep"><span class="time">' + hm(it.startTime) + "</span><div class=\"grow\">";
    transit.forEach(function (l) {
      h += '<span class="chip ' + chipCls(l.mode) + '">' + esc(MODE[l.mode] || l.mode) + " " + esc(l.route && l.route.shortName) + "</span> ";
    });
    h += '<div class="meta">' + (first ? "Peatus: " + esc(first.from.name) + " · " : "") + "saabud " + hm(it.endTime) +
      " · " + Math.round(it.duration / 60) + " min" + (first && first.realTime ? " · reaalajas" : "") + "</div></div>" +
      '<span class="in">' + (mins < 1 ? "nüüd" : mins < 60 ? mins + " min" : Math.floor(mins / 60) + " h " + mins % 60 + " min") + "</span></div>";
    return h;
  }

  function boardHtml(b) {
    if (!b || !b.list.length) return "";
    var h = '<p class="meta board">Järgmised väljumised: ' + esc(b.name) + "</p>";
    b.list.forEach(function (s) {
      var t = (s.serviceDay + s.realtimeDeparture) * 1000, late = Math.round((s.realtimeDeparture - s.scheduledDeparture) / 60);
      if (t < Date.now()) return;
      h += '<div class="dep"><span class="time">' + hm(t) + '</span><div class="grow"><span class="chip ' + chipCls(s.trip.route.mode) + '">' +
        esc(s.trip.route.shortName) + "</span> " + esc(s.headsign) + '</div><span class="' + (late > 0 ? "late" : "") + '">' +
        (s.realtime ? (late > 0 ? "+" + late + " min" : "õigel ajal") : "plaan") + "</span></div>";
    });
    return h;
  }

  function home() {
    title.textContent = "Õigeks ajaks kooli";
    var h = "<h2>Minu marsruudid</h2>";
    if (!state.routes.length) h += '<div class="empty">Marsruute pole veel.<br>Vajuta „+ Lisa marsruut“ ja vali peatused.</div>';
    state.routes.forEach(function (r) {
      var open = r.id === openId, c = cache[r.id];
      h += '<section class="route' + (open ? " open" : "") + '"><div class="route-head">' +
        '<button class="route-toggle" data-open="' + r.id + '" aria-expanded="' + open + '">' + ICON.chev + esc(r.name) + "</button>" +
        '<button class="icon-btn dark' + (r.notify ? " on" : "") + '" data-bell="' + r.id + '" aria-pressed="' + !!r.notify +
        '" aria-label="Teavitused: ' + esc(r.name) + '">' + ICON.bell + "</button></div>" +
        '<div class="route-body"><p class="meta">' + esc(r.from.name) + " → " + esc(r.to.name) + "<br>Pead kohal olema " + r.arrive +
        " (" + r.days.map(function (d) { return DAYS[d]; }).join(" ") + "), teavitus " + r.lead + " min enne lahkumist</p>";
      if (!c || c.loading) h += '<p class="state">Laen väljumisi…</p>';
      else if (c.error && !c.its) h += '<p class="state bad">Andmeid ei saanud: ' + esc(c.error) + '</p>';
      else {
        h += (c.error ? '<p class="state bad">' + esc(c.error) + "</p>" : "") + '<p class="meta">Sihtaeg: ' + hm(+c.target) + (c.target.toDateString() === new Date().toDateString() ? " täna" : " " + pad(c.target.getDate()) + "." + pad(c.target.getMonth() + 1)) + "</p>";
        h += c.its.length ? c.its.map(itinHtml).join("") : '<p class="state">Sobivaid ühendusi ei leitud. Proovi lisada teine transpordiliik.</p>'; h += boardHtml(c.board);
      }
      h += '<div class="btns"><button class="btn ghost" data-ref="' + r.id + '">Värskenda</button>' +
        '<button class="btn ghost" data-edit="' + r.id + '">Muuda</button><button class="btn ghost" data-rev="' + r.id + '">Tagasisuund</button>' +
        '<button class="btn danger" data-del="' + r.id + '">Kustuta</button></div></div></section>';
    });
    view.innerHTML = h;
    var o = state.routes.find(function (x) { return x.id === openId; });
    if (o && !cache[o.id]) refresh(o).then(function () { if (isHome()) home(); }); 
  }
  function isHome() { return !location.hash || location.hash === "#/"; }

  /* ---------- lisa marsruut ---------- */
  function stopPicker(id, label) {
    return '<div class="field"><label for="' + id + '">' + label + '</label><input type="text" id="' + id + '" autocomplete="off" placeholder="Peatuse nimi">' +
      '<div class="sugg" id="' + id + 'S"></div><p class="err" data-e="' + id + '"></p></div>';
  }
  function bindPicker(id, picked, withGeo) {
    var inp = document.getElementById(id), box = document.getElementById(id + "S"), t;
    if (withGeo) {
      var g = document.createElement("button"); g.type = "button"; g.className = "btn ghost small"; g.textContent = "Kasuta minu asukohta";
      inp.parentNode.insertBefore(g, box);
      g.onclick = function () {
        navigator.geolocation && navigator.geolocation.getCurrentPosition(function (p) {
          picked[id] = { name: "Minu asukoht", lat: p.coords.latitude, lon: p.coords.longitude }; inp.value = "Minu asukoht";
        }, function () { box.innerHTML = '<p class="err">Asukohta ei saanud. Otsi peatus nime järgi.</p>'; });
      };
    }
    inp.oninput = function () {
      picked[id] = null; clearTimeout(t); var q = inp.value.trim();
      if (q.length < 2) { box.innerHTML = ""; return; }
      t = setTimeout(function () {
        API.searchStops(q).then(function (list) {
          box.innerHTML = list.length ? "" : '<p class="err">Peatust ei leitud.</p>';
          list.forEach(function (s) {
            var b = document.createElement("button"); b.type = "button"; b.className = "opt";
            b.textContent = s.name + (s.desc ? " (" + s.desc + ")" : "");
            b.onclick = function () { picked[id] = { name: s.name, lat: s.lat, lon: s.lon }; inp.value = s.name; box.innerHTML = ""; };
            box.appendChild(b);
          });
        }).catch(function (e) { box.innerHTML = '<p class="err">Otsing ebaõnnestus: ' + esc(e.message) + "</p>"; });
      }, 300);
    };
  }

  function chk(b) { return b ? " checked" : ""; }
  function addForm(editId) {
    var ex = state.routes.find(function (x) { return x.id === editId; });
    title.textContent = ex ? "Muuda marsruuti" : "Lisa marsruut";
    var picked = ex ? { from: ex.from, to: ex.to } : {};
    var days = [1, 2, 3, 4, 5, 6, 0].map(function (d) {
      return '<input type="checkbox" id="d' + d + '" value="' + d + '"' + chk(ex ? ex.days.indexOf(d) > -1 : d >= 1 && d <= 5) + '><label for="d' + d + '">' + DAYS[d] + "</label>";
    }).join("");
    view.innerHTML = '<form id="f" novalidate>' + stopPicker("from", "Lähtekoht") + stopPicker("to", "Sihtkoht") +
      '<fieldset><legend>Transport</legend><div class="seg">' +
      '<input type="checkbox" id="mB" value="BUS"' + chk(!ex || ex.modes.indexOf("BUS") > -1) + '><label for="mB">Buss</label>' +
      '<input type="checkbox" id="mT" value="TRAM"' + chk(!ex || ex.modes.indexOf("TRAM") > -1) + '><label for="mT">Tramm</label></div><p class="err" data-e="modes"></p></fieldset>' +
      '<div class="row"><div class="field"><label for="arrive">Pead kohal olema</label><input type="time" id="arrive" value="' + (ex ? ex.arrive : "08:30") + '"></div>' +
      '<div class="field"><label for="lead">Teavita</label><select id="lead"><option value="5">5 min enne</option><option value="10" selected>10 min enne</option><option value="15">15 min enne</option></select></div></div>' +
      '<fieldset><legend>Päevad</legend><div class="seg days">' + days + '</div></fieldset>' +
      '<div class="field"><label for="name">Nimi</label><input type="text" id="name" placeholder="nt Kooli"><p class="err" data-e="name"></p></div>' +
      '<div class="btns"><button class="btn" type="submit">Salvesta marsruut</button><button class="btn ghost" type="button" id="cancel">Tühista</button></div></form>';
    bindPicker("from", picked, true); bindPicker("to", picked, false);
    if (ex) {
      document.getElementById("from").value = ex.from.name; document.getElementById("to").value = ex.to.name;
      document.getElementById("name").value = ex.name; document.getElementById("lead").value = ex.lead;
    }
    document.getElementById("cancel").onclick = function () { location.hash = "#/"; };
    document.getElementById("f").onsubmit = function (e) {
      e.preventDefault();
      var v = function (id) { return document.getElementById(id).value.trim(); };
      var modes = [].map.call(document.querySelectorAll("#mB:checked,#mT:checked"), function (x) { return x.value; });
      var ds = [].map.call(document.querySelectorAll(".days input:checked"), function (x) { return +x.value; });
      var errs = {};
      if (!picked.from) errs.from = "Vali lähtekoht pakutud nimekirjast.";
      if (!picked.to) errs.to = "Vali sihtkoht pakutud nimekirjast.";
      if (!modes.length) errs.modes = "Vali vähemalt üks transpordiliik.";
      if (!v("name")) errs.name = "Anna marsruudile nimi.";
      document.querySelectorAll("[data-e]").forEach(function (p) { p.textContent = errs[p.dataset.e] || ""; });
      if (Object.keys(errs).length) return;
      var data = { name: v("name"), from: picked.from, to: picked.to, modes: modes, arrive: v("arrive") || "08:30", days: ds, lead: +v("lead") };
      if (ex) { Object.assign(ex, data); delete cache[ex.id]; if (state.last) delete state.last[ex.id]; openId = ex.id; }
      else { data.id = Date.now(); data.notify = true; state.routes.push(data); openId = data.id; }
      save(); askPermission(); location.hash = "#/";
    };
  }
  function askPermission() { if ("Notification" in window && Notification.permission === "default") Notification.requestPermission(); }

  /* ---------- teavitused ---------- */
  function notes() {
    title.textContent = "Teavitused";
    var h = state.notes.length ? "" : '<div class="empty">Teavitusi pole. Need tulevad enne lahkumist, kui leht on avatud.</div>';
    state.notes.forEach(function (n) {
      h += '<div class="note"><span>' + ICON.bell + "</span><div><b>Marsruut " + esc(n.route) + "</b>" + esc(n.text) + "<br><small>" + esc(n.at) + "</small></div></div>";
    });
    if (state.notes.length) h += '<div class="btns"><button class="btn ghost" id="clear">Tühjenda</button></div>';
    view.innerHTML = h; state.seen = state.notes.length; save(); badge();
    var c = document.getElementById("clear");
    if (c) c.onclick = function () { state.notes = []; state.seen = 0; save(); notes(); };
  }
  function push(r, text) {
    state.notes.unshift({ route: r.name, text: text, at: hm(Date.now()) }); save(); badge();
    if ("Notification" in window && Notification.permission === "granted") { try { new Notification("Marsruut " + r.name, { body: text }); } catch (e) {} }
    if (location.hash === "#/teavitused") notes();
  }
  function check() {
    var now = Date.now();
    state.routes.forEach(function (r) {
      var c = cache[r.id]; if (!r.notify || !c || !c.its) return;
      c.its.forEach(function (it) {
        var mins = Math.ceil((it.startTime - now) / 60000), k = r.id + "-" + it.startTime;
        if (mins > 0 && mins <= r.lead && !state.sent[k]) {
          state.sent[k] = 1;
          var l = it.legs.filter(function (x) { return x.mode !== "WALK"; })[0];
          push(r, (MODE[l.mode] || "Transport") + " " + (l.route ? l.route.shortName : "") + " väljub peatusest " + l.from.name + " " + mins + " min pärast");
        }
      });
    });
  }
  function badge() {
    var n = Math.max(0, state.notes.length - (state.seen || 0));
    bellBtn.innerHTML = ICON.bell + (n ? '<span class="badge">' + n + "</span>" : "");
  }

  /* ---------- sündmused ---------- */
  view.addEventListener("click", function (e) {
    var t = e.target.closest("button"); if (!t) return;
    if (t.dataset.open) { var id = +t.dataset.open; openId = openId === id ? null : id; home(); }
    if (t.dataset.bell) {
      var r = state.routes.find(function (x) { return x.id === +t.dataset.bell; });
      r.notify = !r.notify; save(); if (r.notify) askPermission(); home();
    }
    if (t.dataset.ref) { var rr = state.routes.find(function (x) { return x.id === +t.dataset.ref; }); cache[rr.id] = { loading: true }; home(); refresh(rr).then(function () { if (isHome()) home(); }); }
    if (t.dataset.edit) location.hash = "#/muuda/" + t.dataset.edit;
    if (t.dataset.rev) {
      var s = state.routes.find(function (x) { return x.id === +t.dataset.rev; }), n = JSON.parse(JSON.stringify(s));
      n.id = Date.now(); n.from = s.to; n.to = s.from; n.name = s.name === "Kooli" ? "Koju" : s.name + " tagasi"; n.arrive = "16:00";
      state.routes.push(n); save(); location.hash = "#/muuda/" + n.id;
    }
    if (t.dataset.del && confirm("Kustutad selle marsruudi?")) {
      state.routes = state.routes.filter(function (x) { return x.id !== +t.dataset.del; }); save(); home();
    }
  });
  bellBtn.onclick = function () { location.hash = "#/teavitused"; };
  addBtn.onclick = function () { location.hash = "#/lisa"; };
  function route() {
    var h = location.hash; addBtn.style.display = h === "#/lisa" || h.indexOf("#/muuda/") === 0 ? "none" : "";
    if (h === "#/lisa") addForm(); else if (h.indexOf("#/muuda/") === 0) addForm(+h.split("/")[2]); else if (h === "#/teavitused") notes(); else home();
    badge();
  }
  function background() {
    Promise.all(state.routes.filter(function (r) { return r.notify; }).map(refresh)).then(function () { check(); if (isHome()) home(); });
  }
  window.addEventListener("hashchange", route);
  route(); background();
  setInterval(background, 120000); setInterval(check, 30000);
  setInterval(function () { if (isHome() && !document.activeElement.closest("form")) home(); }, 20000);
})();
