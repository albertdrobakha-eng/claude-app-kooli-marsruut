/* Päris andmed: Transpordiameti Peatus.ee (OpenTripPlanner GraphQL), kus on ka Tallinna bussid ja trammid.
   Kui sul on oma vahendusserver (CORS-i jaoks), muuda ainult seda URL-i. */
var API = (function () {
  "use strict";
  var URL = "https://api.peatus.ee/routing/v1/routers/estonia/index/graphql";

  function gql(query, vars) {
    return fetch(URL, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: query, variables: vars || {} }) })
      .then(function (r) { if (!r.ok) throw new Error("Server vastas: " + r.status); return r.json(); })
      .then(function (j) { if (j.errors) throw new Error(j.errors[0].message); return j.data; });
  }

  function searchStops(name) {
    return gql("query($n:String!){stops(name:$n){gtfsId name desc lat lon vehicleMode}}", { n: name })
      .then(function (d) {
        var seen = {};
        return d.stops.filter(function (s) {
          var k = s.name + (s.desc || ""); if (seen[k]) return false; seen[k] = 1; return true;
        }).slice(0, 6);
      });
  }

  /* Reisiplaan, mis jõuab sihtu hiljemalt `arrive` (Date). */
  function plan(from, to, arrive) {
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    var date = arrive.getFullYear() + "-" + p(arrive.getMonth() + 1) + "-" + p(arrive.getDate());
    var time = p(arrive.getHours()) + ":" + p(arrive.getMinutes());
    var q = "query($f:InputCoordinates!,$t:InputCoordinates!,$d:String,$tm:String){" +
      "plan(from:$f,to:$t,date:$d,time:$tm,arriveBy:true,numItineraries:6){itineraries{startTime endTime duration " +
      "legs{mode startTime endTime realTime from{name stop{gtfsId}} to{name} route{shortName}}}}}";
    return gql(q, { f: { lat: from.lat, lon: from.lon }, t: { lat: to.lat, lon: to.lon }, d: date, tm: time })
      .then(function (d) { return d.plan.itineraries; });
  }

  function departures(id) {
    return gql("query($i:String!){stop(id:$i){stoptimesWithoutPatterns(numberOfDepartures:6){serviceDay scheduledDeparture realtimeDeparture realtime headsign trip{route{shortName mode}}}}}", { i: id })
      .then(function (d) { return d.stop ? d.stop.stoptimesWithoutPatterns : []; });
  }

  return { searchStops: searchStops, plan: plan, departures: departures };
})();
