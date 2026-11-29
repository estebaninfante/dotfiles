// The Apps tab's first row before anything is typed: the apps this machine is
// really opened with, so the cursor lands where Enter is most likely right.
// Pure data in, data out, like Tabs.js and AllTiles.js, so it runs under node
// (tests/menu_unit_test.js).
//
// state.json "appUsage": { "<desktop id>": { n: uses, t: last use, ms epoch } }.
// The weight of a use halves every three weeks, so a habit holds the first row
// and a single fling ages out instead of owning it forever; an app left alone
// for months keeps a weight near zero and never beats anything fresher.

var HALF_LIFE_DAYS = 21
var DAY_MS = 86400000
// Enough for the row plus what competes for it; small enough that the file
// stays readable and one write per launch stays cheap.
var MAX_ENTRIES = 48
// A counter cannot grow without bound in a file read on every open.
var MAX_COUNT = 100000

// One stored use, or null when the file holds something else under that id.
// Both numbers are always written together: an entry missing its stamp cannot
// be weighed by age, so it is not an entry.
function entry(value) {
  if (!value || typeof value !== "object") return null
  var n = Math.floor(Number(value.n))
  var t = Number(value.t)
  if (!isFinite(n) || n <= 0 || !isFinite(t) || t <= 0) return null
  return { n: Math.min(MAX_COUNT, n), t: t }
}

function daysSince(then, now) {
  var elapsed = Number(now) - Number(then)
  return elapsed > 0 ? elapsed / DAY_MS : 0
}

// What one app is worth now by what it was worth then: uses settled by the
// time since the last one. Never negative, never NaN, zero when unreadable.
function score(value, now) {
  var e = entry(value)
  if (!e) return 0
  return e.n * Math.pow(0.5, daysSince(e.t, now) / HALF_LIFE_DAYS)
}

// Best first, ids only: the caller knows which ids the app list holds now, a
// file written months ago may name apps that were uninstalled since. Ties go
// to the more recent use, then to the id, so the order never flickers.
function rank(raw, now) {
  var ids = []
  for (var id in raw || {}) if (id && entry(raw[id])) ids.push(id)
  ids.sort(function(a, b) {
    var diff = score(raw[b], now) - score(raw[a], now)
    if (diff) return diff
    var diff2 = (entry(raw[b]).t || 0) - (entry(raw[a]).t || 0)
    if (diff2) return diff2
    return a < b ? -1 : a > b ? 1 : 0
  })
  return ids
}

// Fixed-size map of clean entries, keeping the best MAX_ENTRIES by weight at
// `now` so one exploration cannot push a habit out.
function prune(raw, now) {
  var next = {}
  var ids = rank(raw, now)
  for (var i = 0; i < ids.length && i < MAX_ENTRIES; i++) next[ids[i]] = entry(raw[ids[i]])
  return next
}

function normalize(raw, now) {
  return prune(raw, now || Date.now())
}

// A new map with one more use of `id`; the old one is left untouched, so a
// QML binding on it re-evaluates. null when the id is unusable.
function record(raw, id, now) {
  var appId = String(id || "")
  if (!appId) return null
  var at = Number(now) || Date.now()
  var next = {}
  for (var key in raw || {}) {
    var e = entry(raw[key])
    if (key && e) next[key] = e
  }
  var prev = entry(next[appId]) || { n: 0, t: 0 }
  next[appId] = { n: Math.min(MAX_COUNT, prev.n + 1), t: at }
  return prune(next, at)
}

// How many of the top ids are actually on offer: the row keeps its shape when
// some of the remembered apps are gone.
function topIds(raw, now, limit, available) {
  var ids = rank(raw, now)
  var out = []
  for (var i = 0; i < ids.length && out.length < limit; i++) {
    if (available && available(ids[i]) === false) continue
    out.push(ids[i])
  }
  return out
}

// The app rows with the predicted ones moved to the front, in their predicted
// order: `slots` of them, the first row of the grid or the first lines of the
// list. Every other row keeps the order it came in with, nothing is dropped
// and nothing is repeated. A predicted app the rows do not hold (uninstalled
// since) is skipped, so the row keeps its shape with what there is. Returns
// `rows` itself when there is nothing to move.
function firstRow(rows, raw, now, slots) {
  var list = rows || []
  var limit = Math.max(0, Math.floor(Number(slots)) || 0)
  if (list.length < 2 || limit < 1) return list
  var offered = {}
  for (var i = 0; i < list.length; i++) offered[String(list[i] && list[i].appId)] = true
  var ids = topIds(raw, now, limit, function(id) { return offered[String(id)] === true })
  if (ids.length === 0) return list
  var moved = {}
  var out = []
  for (var k = 0; k < ids.length; k++) {
    moved[ids[k]] = true
    for (var r = 0; r < list.length; r++)
      if (String(list[r] && list[r].appId) === ids[k]) { out.push(list[r]); break }
  }
  for (var j = 0; j < list.length; j++)
    if (moved[String(list[j] && list[j].appId)] !== true) out.push(list[j])
  return out
}

if (typeof module !== "undefined") {
  module.exports = {
    HALF_LIFE_DAYS: HALF_LIFE_DAYS,
    MAX_ENTRIES: MAX_ENTRIES,
    entry: entry,
    score: score,
    rank: rank,
    normalize: normalize,
    record: record,
    topIds: topIds,
    firstRow: firstRow
  }
}
