// demo/main.tsx
import { createRoot } from "react-dom/client";
import { useState as useState14, useEffect as useEffect7 } from "react";

// demo/intelligence.tsx
import {
  useState as useState7,
  useEffect as useEffect3,
  useMemo as useMemo2,
} from "react";

// src/lib/time.ts
var PATIENT_TZ = "America/New_York";
function treatmentTime(t) {
  return typeof t.mills === "number" && t.mills > 0
    ? t.mills
    : Date.parse(t.created_at);
}
var hourFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: PATIENT_TZ,
  hour: "2-digit",
  hour12: false,
});
var weekdayFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: PATIENT_TZ,
  weekday: "short",
});
function localHour(ts) {
  const d = typeof ts === "number" ? new Date(ts) : ts;
  const h = parseInt(hourFmt.format(d), 10);
  return h === 24 ? 0 : h;
}
function localDateKey(ts) {
  const d = typeof ts === "number" ? new Date(ts) : ts;
  return d.toLocaleDateString("en-CA", { timeZone: PATIENT_TZ });
}

// src/lib/prediction/physiological-model.ts
var FIVE_MIN_MS = 5 * 6e4;
function getActiveProfile(profile) {
  const name = profile.defaultProfile;
  return profile.store[name];
}
function getScheduledValue(schedule, atTime) {
  if (schedule.length === 0) return 0;
  const d = new Date(atTime);
  const secondsOfDay =
    d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
  let value = schedule[0].value;
  for (const entry of schedule) {
    if (entry.timeAsSeconds <= secondsOfDay) {
      value = entry.value;
    } else {
      break;
    }
  }
  return value;
}
var INSULIN_DELAY_MIN = 10;
function iobCurvePercent(minutesAge, diaMinutes) {
  const effectiveAge = minutesAge - INSULIN_DELAY_MIN;
  if (effectiveAge <= 0) return 1;
  if (minutesAge >= diaMinutes) return 0;
  const td = diaMinutes - INSULIN_DELAY_MIN;
  const tp = 75 - INSULIN_DELAY_MIN;
  const t = effectiveAge;
  const tau = (tp * (1 - tp / td)) / (1 - (2 * tp) / td);
  const a = (2 * tau) / td;
  const S = 1 / (1 - a + (1 + a) * Math.exp(-td / tau));
  const iob =
    1 -
    S *
      (1 - a) *
      (((t * t) / (tau * td * (1 - a)) - t / tau - 1) * Math.exp(-t / tau) + 1);
  return Math.max(0, Math.min(1, iob));
}
function calculateIOB(treatments, profile, atTime) {
  const active = getActiveProfile(profile);
  const diaHours =
    typeof active.dia === "string" ? parseFloat(active.dia) : active.dia;
  const diaMinutes = diaHours * 60;
  let iob = 0;
  for (const t of treatments) {
    if (t.insulin && t.insulin > 0) {
      const age = (atTime - treatmentTime(t)) / 6e4;
      if (age >= 0 && age < diaMinutes) {
        iob += t.insulin * iobCurvePercent(age, diaMinutes);
      }
    }
    if (
      t.eventType === "Temp Basal" &&
      t.duration &&
      t.duration > 0 &&
      (t.rate !== void 0 || t.absolute !== void 0)
    ) {
      const startTime = treatmentTime(t);
      const endTime = startTime + t.duration * 6e4;
      const rate = t.absolute ?? t.rate ?? 0;
      const scheduledBasal = getScheduledValue(active.basal, startTime);
      const deltaRate = rate - scheduledBasal;
      if (
        deltaRate !== 0 &&
        startTime < atTime &&
        endTime > atTime - diaMinutes * 6e4
      ) {
        const overlapStart = Math.max(startTime, atTime - diaMinutes * 6e4);
        const overlapEnd = Math.min(endTime, atTime);
        const durationHrs = (overlapEnd - overlapStart) / 36e5;
        const extraInsulin = deltaRate * durationHrs;
        const avgAge = (atTime - (overlapStart + overlapEnd) / 2) / 6e4;
        iob += extraInsulin * iobCurvePercent(avgAge, diaMinutes);
      }
    }
  }
  return Math.max(0, iob);
}

// src/lib/types.ts
var TREND_ARROWS = {
  DoubleUp: "\u21C8",
  SingleUp: "\u2191",
  FortyFiveUp: "\u2197",
  Flat: "\u2192",
  FortyFiveDown: "\u2198",
  SingleDown: "\u2193",
  DoubleDown: "\u21CA",
  "NOT COMPUTABLE": "\xB7",
  "RATE OUT OF RANGE": "\u26A0",
  None: "\xB7",
};
var TREND_LABELS = {
  DoubleUp: "Rising fast",
  SingleUp: "Rising",
  FortyFiveUp: "Rising slowly",
  Flat: "Steady",
  FortyFiveDown: "Falling slowly",
  SingleDown: "Falling",
  DoubleDown: "Falling fast",
  "NOT COMPUTABLE": "calculating",
  "RATE OUT OF RANGE": "Out of range",
  None: "waiting",
};
var GLUCOSE_RANGES = {
  URGENT_LOW: 54,
  LOW: 70,
  TARGET_LOW: 70,
  TARGET_HIGH: 180,
  HIGH: 250,
  URGENT_HIGH: 300,
};

// src/lib/trends-data.ts
function dayBounds(day2) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day2)) return null;
  const epoch = Date.parse(day2 + "T00:00:00Z");
  if (!Number.isFinite(epoch) || iso(epoch).slice(0, 10) !== day2) return null;
  function midnight(t) {
    const noon = t + 12 * HOUR;
    return noon - localHour(noon) * HOUR;
  }
  function boundary(t) {
    let m = midnight(t);
    while (localHour(m) !== 0) m += localHour(m) === 23 ? HOUR : -HOUR;
    return m;
  }
  return [boundary(epoch), boundary(epoch + 24 * HOUR)];
}
function stoppedBolusLabel(t) {
  if (!t.bolusCompletion) return null;
  const reason =
    t.bolusCompletion.charAt(0).toUpperCase() + t.bolusCompletion.slice(1);
  const units =
    t.insulinRequested === void 0
      ? ""
      : t.insulin == null
        ? `: bolus of ${t.insulinRequested.toFixed(2)} U`
        : `: ${t.insulin.toFixed(2)} of ${t.insulinRequested.toFixed(2)} U`;
  const carbs = t.carbsEntered
    ? `; ${t.carbs && t.carbs > 0 ? t.carbs : 0} of ${t.carbsEntered} g counted`
    : "";
  return reason + units + carbs;
}
var MIN = 6e4;
var HOUR = 36e5;
var TREATMENT_LOOKBACK_MS = 8 * HOUR;
var iso = (ms) => new Date(ms).toISOString();
function atLocalHour(midnight, hour) {
  let t = midnight + hour * HOUR;
  while (localHour(t) > hour) t -= HOUR;
  while (localHour(t) < hour) t += HOUR;
  return t;
}
function trendDayBounds(date2, startHour = 0) {
  const bounds = dayBounds(date2);
  if (!bounds || !startHour) return bounds;
  return [atLocalHour(bounds[0], startHour), atLocalHour(bounds[1], startHour)];
}
function trendDateKey(now, startHour = 0) {
  const key = localDateKey(now);
  if (!startHour || localHour(now) >= startHour) return key;
  return new Date(Date.parse(key + "T00:00:00Z") - 864e5)
    .toISOString()
    .slice(0, 10);
}
var round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
function classifyTreatments(treatments) {
  const out = {
    boluses: [],
    loggedCarbs: [],
    events: [],
    tempBasals: [],
    modes: [],
  };
  const seen = /* @__PURE__ */ new Set();
  const sorted = [...treatments]
    .map((t) => ({ t, ms: treatmentTime(t) }))
    .filter((x2) => Number.isFinite(x2.ms))
    .sort((a, b) => a.ms - b.ms);
  for (const { t, ms } of sorted) {
    if (t._id) {
      if (seen.has(t._id)) continue;
      seen.add(t._id);
    }
    const type = t.eventType;
    if (
      type === "Combo Bolus" ||
      type === "Meal Bolus" ||
      type === "Correction Bolus"
    ) {
      const units = t.insulin ?? 0;
      const carbs = t.carbs ?? 0;
      if (!(units > 0) && !(carbs > 0)) continue;
      const notes = t.notes ?? "";
      const kind = /Automatic/i.test(notes)
        ? "automatic"
        : /Extended/i.test(notes)
          ? "extended"
          : "standard";
      out.boluses.push({
        t: iso(ms),
        ms,
        units,
        kind,
        override: /\(Override\)/i.test(notes),
        declinedCorrection: /Declined Correction/i.test(notes),
        carbs: carbs > 0 ? carbs : null,
        bg: typeof t.glucose === "number" && t.glucose > 0 ? t.glucose : null,
        ...(stoppedBolusLabel(t) ? { stopped: stoppedBolusLabel(t) } : {}),
      });
    } else if (type === "Temp Basal") {
      const rate = t.absolute ?? t.rate;
      if (
        typeof rate !== "number" ||
        !Number.isFinite(rate) ||
        !t.duration ||
        t.duration <= 0
      )
        continue;
      out.tempBasals.push({
        ms,
        end: ms + t.duration * MIN,
        rate,
        reason: t.reason ?? "",
      });
    } else if (type === "Site Change")
      out.events.push({
        t: iso(ms),
        ms,
        type: "site_change",
        label: "Site change",
      });
    else if (type === "Basal Suspension")
      out.events.push({
        t: iso(ms),
        ms,
        type: "suspend",
        label: "Pump suspended",
      });
    else if (type === "Basal Resume")
      out.events.push({
        t: iso(ms),
        ms,
        type: "resume",
        label: "Pump resumed",
      });
    else if (type === "Sensor Start")
      out.events.push({
        t: iso(ms),
        ms,
        type: "sensor_start",
        label: "Sensor started",
      });
    else if (type === "Sleep" || type === "Exercise") {
      const text = `${t.reason ?? ""} ${t.notes ?? ""}`;
      const open = /Not Ended/i.test(text);
      const end2 = open ? null : ms + Math.max(0, t.duration ?? 0) * MIN;
      out.modes.push({
        kind: type === "Sleep" ? "sleep" : "exercise",
        ms,
        end: end2,
        start: iso(ms),
        endIso: end2 === null ? null : iso(end2),
      });
    } else if (type === "Alarm")
      out.events.push({
        t: iso(ms),
        ms,
        type: "alarm",
        label: (t.notes || t.reason || "Pump alarm").toString(),
      });
    else if (type === "CGM Alert")
      out.events.push({
        t: iso(ms),
        ms,
        type: "cgm_alert",
        label: (t.reason || t.notes || "CGM alert").toString(),
      });
    else if (type === "Insulin Change")
      out.events.push({
        t: iso(ms),
        ms,
        type: "cartridge",
        label: (t.notes || t.reason || "Cartridge filled").toString(),
      });
    else if (type === "BG Check")
      out.events.push({
        t: iso(ms),
        ms,
        type: "fingerstick",
        label: t.glucose ? `Fingerstick ${t.glucose}` : "Fingerstick",
      });
    else if (type === "Sensor Stop")
      out.events.push({
        t: iso(ms),
        ms,
        type: "sensor_stop",
        label: "Sensor stopped",
      });
    else if (
      (t.carbs ?? 0) > 0 &&
      !/tconnectsync/i.test(t.enteredBy ?? "") &&
      !t.bridge
    ) {
      out.loggedCarbs.push({ t: iso(ms), ms, grams: t.carbs });
    }
  }
  return out;
}
function basalMinutes(c, start2, end2) {
  const n = Math.max(0, Math.ceil((end2 - start2) / MIN));
  const rate = new Float64Array(n).fill(NaN);
  const reason = new Array(n).fill("");
  const suspended = new Uint8Array(n);
  const idx = (ms) => Math.round((ms - start2) / MIN);
  for (const b of c.tempBasals) {
    for (let i = Math.max(0, idx(b.ms)); i < Math.min(n, idx(b.end)); i++) {
      rate[i] = b.rate;
      reason[i] = b.reason;
    }
  }
  const ev = c.events.filter(
    (e) => e.type === "suspend" || e.type === "resume",
  );
  for (let k = 0; k < ev.length; k++) {
    if (ev[k].type !== "suspend") continue;
    const next = ev.slice(k + 1).find((e) => e.type === "resume");
    const from = Math.max(0, idx(ev[k].ms));
    const to = Math.min(n, next ? idx(next.ms) : n);
    for (let i = from; i < to; i++) {
      rate[i] = 0;
      reason[i] = "Suspended";
      suspended[i] = 1;
    }
  }
  return { start: start2, rate, reason, suspended };
}
function basalSegments(b) {
  const out = [];
  let cur = null;
  for (let i = 0; i < b.rate.length; i++) {
    const r = b.rate[i];
    const t0 = b.start + i * MIN;
    if (Number.isNaN(r)) {
      cur = null;
      continue;
    }
    const rr = round(r, 3);
    if (
      cur &&
      cur.rate === rr &&
      cur.reason === b.reason[i] &&
      Date.parse(cur.end) === t0
    ) {
      cur.end = iso(t0 + MIN);
    } else {
      cur = {
        start: iso(t0),
        end: iso(t0 + MIN),
        rate: rr,
        reason: b.reason[i],
      };
      out.push(cur);
    }
  }
  return out;
}
function iobSeries(treatments, profile, from, to, stepMs) {
  if (!profile) return [];
  const rows = treatments
    .map((t) => ({ t, ms: treatmentTime(t) }))
    .filter(
      (x2) =>
        Number.isFinite(x2.ms) &&
        ((x2.t.insulin ?? 0) > 0 || x2.t.eventType === "Temp Basal"),
    )
    .sort((a, b) => a.ms - b.ms);
  const out = [];
  let lo = 0;
  for (let ms = from; ms <= to; ms += stepMs) {
    while (lo < rows.length && rows[lo].ms < ms - TREATMENT_LOOKBACK_MS) lo++;
    let hi = lo;
    while (hi < rows.length && rows[hi].ms <= ms) hi++;
    out.push({
      ms,
      units: round(
        calculateIOB(
          rows.slice(lo, hi).map((r) => r.t),
          profile,
          ms,
        ),
        3,
      ),
    });
  }
  return out;
}
function percentile(sorted, p) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos),
    hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
function modeMinutes(modes, kind, from, to, now) {
  let total = 0;
  for (const m of modes) {
    if (m.kind !== kind) continue;
    const a = Math.max(m.ms, from),
      b = Math.min(m.end ?? now, to);
    if (b > a) total += b - a;
  }
  return Math.round(total / MIN);
}
function buildTrendDay(input) {
  const startHour = input.dayStartHour ?? 0;
  const bounds = trendDayBounds(input.date, startHour);
  if (!bounds) return null;
  const start2 = bounds[0];
  const end2 = Math.min(bounds[1], input.now);
  const c = classifyTreatments(input.treatments);
  const inDay = (ms) => ms >= start2 && ms < end2;
  const glucose = input.readings
    .filter(
      (r) =>
        typeof r.sgv === "number" &&
        r.date >= start2 &&
        r.date < bounds[1] &&
        r.date <= end2,
    )
    .sort((a, b) => a.date - b.date)
    .map((r) => ({ t: iso(r.date), mgdl: r.sgv }));
  const boluses = c.boluses
    .filter((b) => inDay(b.ms))
    .map(({ ms: _ms, ...b }) => b);
  const loggedCarbs = c.loggedCarbs
    .filter((x2) => inDay(x2.ms))
    .map(({ ms: _ms, ...x2 }) => x2);
  const events = c.events
    .filter((e) => inDay(e.ms))
    .map(({ ms: _ms, ...e }) => e);
  const bm = basalMinutes(c, start2, end2);
  let basalUnits = 0;
  for (const r of bm.rate) if (!Number.isNaN(r)) basalUnits += r / 60;
  const iob = iobSeries(
    input.treatments,
    input.profile,
    start2,
    end2,
    5 * MIN,
  ).map((p) => ({ t: iso(p.ms), units: p.units }));
  const inRange = glucose.filter(
    (g) => g.mgdl >= GLUCOSE_RANGES.LOW && g.mgdl <= GLUCOSE_RANGES.TARGET_HIGH,
  ).length;
  const mean2 = glucose.reduce((s, g) => s + g.mgdl, 0);
  const carbsGrams =
    boluses.reduce((s, b) => s + (b.carbs ?? 0), 0) +
    loggedCarbs.reduce((s, x2) => s + x2.grams, 0);
  const cycle = (input.controlIq ?? []).filter(
    (r) => r.ms >= start2 && r.ms <= end2,
  );
  const cycleIob = cycle
    .filter((r) => r.netIobUnits !== void 0)
    .map((r) => ({ t: iso(r.ms), units: r.netIobUnits }));
  const cyclePred = cycle
    .filter((r) => r.predictedMgdl !== void 0)
    .map((r) => ({ t: iso(r.ms), predictedMgdl: r.predictedMgdl }));
  const modes = c.modes
    .filter((m) => m.ms < end2 && (m.end ?? Infinity) > start2)
    .map((m) => ({ kind: m.kind, start: m.start, end: m.endIso }));
  return {
    date: input.date,
    start: iso(start2),
    end: iso(end2),
    generatedAt: iso(input.now),
    ...(startHour ? { dayStartHour: startHour } : {}),
    glucose,
    forecast: input.forecast,
    forecastUnavailableReason: input.forecastUnavailableReason,
    basal: basalSegments(bm),
    boluses,
    loggedCarbs,
    iob,
    pumpIob: cycleIob.length
      ? cycleIob
      : input.pumpIob.filter((p) => {
          const ms = Date.parse(p.t);
          return ms >= start2 && ms <= end2;
        }),
    ...(modes.length ? { modes } : {}),
    ...(cyclePred.length ? { controlIq: cyclePred } : {}),
    events,
    summary: {
      readings: glucose.length,
      inRangePct: glucose.length
        ? round((inRange / glucose.length) * 100, 1)
        : null,
      meanMgdl: glucose.length ? Math.round(mean2 / glucose.length) : null,
      bolusUnits: round(
        boluses.reduce((s, b) => s + b.units, 0),
        2,
      ),
      basalUnits: round(basalUnits, 2),
      carbsGrams: Math.round(carbsGrams),
      automaticBoluses: boluses.filter((b) => b.kind === "automatic").length,
      mealBoluses: boluses.filter(
        (b) => b.kind !== "automatic" && b.carbs !== null,
      ).length,
    },
  };
}
function completeDays(days, now, startHour = 0) {
  const today = Date.parse(trendDateKey(now, startHour) + "T00:00:00Z");
  return Array.from({ length: days }, (_, i) =>
    new Date(today - (days - i) * 864e5).toISOString().slice(0, 10),
  );
}
function buildTrendPatterns(input) {
  const startHour = input.dayStartHour ?? 0;
  const keys = completeDays(input.days, input.now, startHour);
  const spans2 = keys.map((k) => trendDayBounds(k, startHour));
  if (spans2.some((s) => !s)) return null;
  const start2 = spans2[0][0];
  const end2 = spans2[spans2.length - 1][1];
  const c = classifyTreatments(input.treatments);
  const bm = basalMinutes(c, start2, end2);
  const hourCache = /* @__PURE__ */ new Map();
  const hourOf = (ms) => {
    const k = Math.floor(ms / HOUR);
    let h = hourCache.get(k);
    if (h === void 0) {
      h = localHour(k * HOUR);
      hourCache.set(k, h);
    }
    return h;
  };
  const dayOf = (ms) => spans2.findIndex((s) => ms >= s[0] && ms < s[1]);
  const cell = keys.map(() =>
    Array.from({ length: 24 }, () => ({
      sum: 0,
      n: 0,
      susp: 0,
      auto: 0,
      units: 0,
      meals: 0,
      grams: 0,
      iobs: [],
    })),
  );
  keys.forEach((_, d) => {
    const [a, b] = spans2[d];
    for (let ms = a; ms < b; ms += MIN) {
      const i = Math.round((ms - start2) / MIN);
      const x2 = cell[d][hourOf(ms)];
      if (bm.suspended[i]) x2.susp++;
      if (!Number.isNaN(bm.rate[i])) {
        x2.sum += bm.rate[i] / 60;
        x2.n++;
      }
    }
  });
  const iob = iobSeries(
    input.treatments,
    input.profile,
    start2,
    end2 - 1,
    15 * MIN,
  );
  const iobByHour = Array.from({ length: 24 }, () => []);
  for (const p of iob) {
    const h = hourOf(p.ms);
    iobByHour[h].push(p.units);
    const d = dayOf(p.ms);
    if (d >= 0 && Number.isFinite(bm.rate[Math.floor((p.ms - start2) / MIN)]))
      cell[d][h].iobs.push(p.units);
  }
  const autoN = new Array(24).fill(0),
    autoU = new Array(24).fill(0),
    mealN = new Array(24).fill(0),
    carbs = new Array(24).fill(0);
  const daily = keys.map((date2, d) => ({
    date: date2,
    totalUnits: 0,
    basalUnits: round(
      cell[d].reduce((s, x2) => s + x2.sum, 0),
      2,
    ),
    bolusUnits: 0,
    automaticUnits: 0,
    carbsGrams: 0,
    mealBoluses: 0,
    automaticBoluses: 0,
    suspendMinutes: cell[d].reduce((s, x2) => s + x2.susp, 0),
    siteChange: false,
  }));
  for (const b of c.boluses) {
    const d = dayOf(b.ms);
    if (d < 0) continue;
    const h = hourOf(b.ms);
    const bucket = cell[d][h];
    if (b.kind === "automatic") {
      bucket.auto++;
      bucket.units += b.units;
    } else if (b.carbs !== null) bucket.meals++;
    bucket.grams += b.carbs ?? 0;
    daily[d].bolusUnits += b.units;
    carbs[h] += b.carbs ?? 0;
    daily[d].carbsGrams += b.carbs ?? 0;
    if (b.kind === "automatic") {
      autoN[h]++;
      autoU[h] += b.units;
      daily[d].automaticBoluses++;
      daily[d].automaticUnits += b.units;
    } else if (b.carbs !== null) {
      mealN[h]++;
      daily[d].mealBoluses++;
    }
  }
  for (const x2 of c.loggedCarbs) {
    const d = dayOf(x2.ms);
    if (d < 0) continue;
    cell[d][hourOf(x2.ms)].grams += x2.grams;
    carbs[hourOf(x2.ms)] += x2.grams;
    daily[d].carbsGrams += x2.grams;
  }
  for (const e of c.events) {
    const d = e.type === "site_change" ? dayOf(e.ms) : -1;
    if (d >= 0) daily[d].siteChange = true;
  }
  if (c.modes.length) {
    daily.forEach((row, d) => {
      row.sleepMinutes = modeMinutes(
        c.modes,
        "sleep",
        spans2[d][0],
        spans2[d][1],
        input.now,
      );
      row.exerciseMinutes = modeMinutes(
        c.modes,
        "exercise",
        spans2[d][0],
        spans2[d][1],
        input.now,
      );
    });
  }
  for (const row of daily) {
    row.bolusUnits = round(row.bolusUnits, 2);
    row.automaticUnits = round(row.automaticUnits, 2);
    row.carbsGrams = Math.round(row.carbsGrams);
    row.totalUnits = round(row.basalUnits + row.bolusUnits, 2);
  }
  const hourly = Array.from({ length: 24 }, (_, hour) => {
    const covered = cell.map((day2) => day2[hour]).filter((x2) => x2.n >= 30);
    const mean2 = (k) =>
      round(covered.reduce((s, x2) => s + x2[k], 0) / covered.length, 3);
    const rates = covered
      .map((x2) => x2.sum / (x2.n / 60))
      .sort((a, b) => a - b);
    const q = (p) => {
      const v = percentile(rates, p);
      return v === null ? null : round(v, 3);
    };
    const iobs = [...iobByHour[hour]].sort((a, b) => a - b);
    const iv = percentile(iobs, 0.5);
    return {
      hour,
      covered: covered.length
        ? {
            days: covered.length,
            auto: mean2("auto"),
            units: mean2("units"),
            meals: mean2("meals"),
            carbs: mean2("grams"),
            suspended: mean2("susp"),
            iob: percentile(
              covered.flatMap((x2) => x2.iobs).sort((a, b) => a - b),
              0.5,
            ),
          }
        : null,
      basalMedian: q(0.5),
      basalP25: q(0.25),
      basalP75: q(0.75),
      iobMedian: iv === null ? null : round(iv, 3),
      automaticBolusesPerDay: round(autoN[hour] / input.days, 3),
      automaticUnitsPerDay: round(autoU[hour] / input.days, 3),
      mealBolusesPerDay: round(mealN[hour] / input.days, 3),
      carbsPerDay: round(carbs[hour] / input.days, 2),
      suspendMinutesPerDay: round(
        cell.reduce((s, day2) => s + day2[hour].susp, 0) / input.days,
        2,
      ),
    };
  });
  return {
    days: input.days,
    start: iso(start2),
    end: iso(end2),
    ...(startHour ? { dayStartHour: startHour } : {}),
    hourly,
    daily,
  };
}

// src/lib/demo-data.ts
var FIVE_MIN_MS2 = 5 * 6e4;
var HOUR_MS = 60 * 6e4;
var DAY_MS = 24 * HOUR_MS;
var WINDOW_DAYS = 14;
var POINTS = WINDOW_DAYS * (DAY_MS / FIVE_MIN_MS2);
var DEFAULT_PROFILE_NAME = "Demo";
var DIA_HOURS = 5;
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 1831565813) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function rand(rng, min, max) {
  return min + rng() * (max - min);
}
function round1(v) {
  return Math.round(v * 10) / 10;
}
function roundTo(v, step2) {
  return Math.round(v / step2) * step2;
}
function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
function iso2(ms) {
  return new Date(ms).toISOString();
}
function localHourFrac(ms) {
  const d = new Date(ms);
  return localHour(ms) + d.getUTCMinutes() / 60 + d.getSeconds() / 3600;
}
function localMidnight(ms) {
  return Math.round(ms - localHourFrac(ms) * HOUR_MS);
}
function easternOffset(ms) {
  const offset = localHour(ms) - new Date(ms).getUTCHours();
  return (offset > 0 ? offset - 24 : offset) * 60;
}
function hhmm(secondsOfDay) {
  const h = Math.floor(secondsOfDay / 3600);
  const m = Math.floor((secondsOfDay % 3600) / 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
function scheduleEntry(hour, value) {
  const secs = hour * 3600;
  return { time: hhmm(secs), value: round1(value), timeAsSeconds: secs };
}
function scheduledValue(schedule, atMs) {
  const secondsOfDay = Math.floor((atMs - localMidnight(atMs)) / 1e3);
  let value = schedule[0].value;
  for (const entry of schedule) {
    if (entry.timeAsSeconds <= secondsOfDay) value = entry.value;
    else break;
  }
  return value;
}
function directionFromDelta(delta) {
  if (delta === null) return { direction: "Flat", trend: 4 };
  if (delta >= 15) return { direction: "DoubleUp", trend: 1 };
  if (delta >= 10) return { direction: "SingleUp", trend: 2 };
  if (delta >= 5) return { direction: "FortyFiveUp", trend: 3 };
  if (delta > -5) return { direction: "Flat", trend: 4 };
  if (delta > -10) return { direction: "FortyFiveDown", trend: 5 };
  if (delta > -15) return { direction: "SingleDown", trend: 6 };
  return { direction: "DoubleDown", trend: 7 };
}
function batemanShape(minutesSince, tp, horizonMin) {
  if (minutesSince < 0 || minutesSince > horizonMin) return 0;
  const x2 = minutesSince / tp;
  return x2 * Math.exp(1 - x2);
}
function buildDataset(seed, anchorMs) {
  const rng = mulberry32(seed);
  const startMs = anchorMs - (POINTS - 1) * FIVE_MIN_MS2;
  const windowStartDay = localMidnight(startMs);
  const dayCount = Math.ceil((anchorMs - windowStartDay) / DAY_MS) + 1;
  const basalSchedule = [
    scheduleEntry(0, rand(rng, 0.85, 1)),
    scheduleEntry(4, rand(rng, 1, 1.2)),
    scheduleEntry(9, rand(rng, 0.85, 1)),
    scheduleEntry(15, rand(rng, 0.8, 0.95)),
    scheduleEntry(21, rand(rng, 0.9, 1.05)),
  ];
  const carbRatioSchedule = [
    scheduleEntry(0, rand(rng, 9, 11)),
    scheduleEntry(7, rand(rng, 8, 9.5)),
    scheduleEntry(12, rand(rng, 9, 11)),
    scheduleEntry(18, rand(rng, 8.5, 10)),
  ];
  const sensSchedule = [
    scheduleEntry(0, rand(rng, 43, 48)),
    scheduleEntry(6, rand(rng, 40, 45)),
    scheduleEntry(12, rand(rng, 45, 50)),
    scheduleEntry(18, rand(rng, 42, 47)),
  ];
  const targetLowSchedule = [scheduleEntry(0, 70)];
  const targetHighSchedule = [scheduleEntry(0, 180)];
  const timezone = PATIENT_TZ;
  const profile = {
    _id: "demo-profile-1",
    defaultProfile: DEFAULT_PROFILE_NAME,
    startDate: iso2(windowStartDay - 30 * DAY_MS),
    created_at: iso2(windowStartDay - 30 * DAY_MS),
    store: {
      [DEFAULT_PROFILE_NAME]: {
        dia: DIA_HOURS,
        carbratio: carbRatioSchedule,
        sens: sensSchedule,
        basal: basalSchedule,
        target_low: targetLowSchedule,
        target_high: targetHighSchedule,
        timezone,
        units: "mg/dl",
      },
    },
  };
  function basalAt(ms) {
    return scheduledValue(basalSchedule, ms);
  }
  function carbRatioAt(ms) {
    return scheduledValue(carbRatioSchedule, ms);
  }
  function isfAt(ms) {
    return scheduledValue(sensSchedule, ms);
  }
  function baselineAt(ms) {
    const h = localHourFrac(ms);
    return 108 + 12 * Math.cos(((h - 4) / 24) * 2 * Math.PI);
  }
  const meals = [];
  const corrections = [];
  const siteChanges = [];
  const sensorStarts = [];
  const lows = [];
  const mealSlots = [
    { hour: 7.5, jitter: 0.75 },
    { hour: 12.25, jitter: 0.75 },
    { hour: 18.5, jitter: 0.75 },
  ];
  for (let day2 = -1; day2 <= dayCount; day2++) {
    const dayStart = windowStartDay + day2 * DAY_MS;
    for (const slot of mealSlots) {
      const atMs =
        dayStart +
        Math.round(
          (slot.hour + rand(rng, -slot.jitter, slot.jitter)) * HOUR_MS,
        );
      if (atMs < startMs - 4 * HOUR_MS || atMs > anchorMs) continue;
      const carbs = roundTo(rand(rng, 30, 80), 5);
      const preBg = baselineAt(atMs) + rand(rng, -10, 10);
      const target = 110;
      const cr = carbRatioAt(atMs);
      const isf = isfAt(atMs);
      const insulin = clamp(round1(carbs / cr + (preBg - target) / isf), 1, 8);
      meals.push({ atMs, carbs, insulin, preBg, kind: "meal" });
    }
    if (rng() < 0.25) {
      const atMs = dayStart + Math.round(rand(rng, 15, 20.5) * HOUR_MS);
      if (atMs >= startMs - 2 * HOUR_MS && atMs <= anchorMs) {
        const carbs = roundTo(rand(rng, 15, 30), 5);
        const preBg = baselineAt(atMs) + rand(rng, -10, 10);
        const insulin = clamp(round1(carbs / carbRatioAt(atMs)), 0.5, 4);
        meals.push({ atMs, carbs, insulin, preBg, kind: "snack" });
      }
    }
    if (rng() < 0.6) {
      const atMs = dayStart + Math.round(rand(rng, 9, 22) * HOUR_MS);
      if (atMs >= startMs && atMs <= anchorMs) {
        corrections.push({
          atMs,
          insulin: round1(rand(rng, 1, 3)),
          automatic: false,
        });
      }
    }
    const autoCount = Math.floor(rand(rng, 1, 4));
    for (let i = 0; i < autoCount; i++) {
      const atMs = dayStart + Math.round(rand(rng, 0, 24) * HOUR_MS);
      if (atMs >= startMs && atMs <= anchorMs) {
        corrections.push({
          atMs,
          insulin: round1(rand(rng, 0.1, 0.6)),
          automatic: true,
        });
      }
    }
    if (day2 >= 0 && day2 % 3 === 0) {
      const atMs = dayStart + Math.round(rand(rng, 8, 10) * HOUR_MS);
      if (atMs >= startMs && atMs <= anchorMs) siteChanges.push(atMs);
    }
    if (day2 >= 0 && day2 % 10 === 0) {
      const atMs = dayStart + Math.round(rand(rng, 7, 9) * HOUR_MS);
      if (atMs >= startMs && atMs <= anchorMs) sensorStarts.push(atMs);
    }
    if (rng() < 0.65) {
      const atMs = dayStart + Math.round(rand(rng, 1, 23) * HOUR_MS);
      if (atMs >= startMs && atMs <= anchorMs) {
        lows.push({
          atMs,
          troughDepth: rand(rng, 38, 68),
          troughMinutesOut: rand(rng, 15, 30),
        });
      }
    }
  }
  const chronoValues = new Array(POINTS);
  const responses = meals.map((meal) => ({
    meal,
    peak: rand(rng, 32, 88),
    amplitude: rand(rng, 0.6, 2.6),
    descent: rand(rng, 10, 60),
    delay: rand(rng, 80, 145),
  }));
  let noise = 0,
    drift = 0,
    velocity = 0;
  for (let i = 0; i < POINTS; i++) {
    const t = startMs + i * FIVE_MIN_MS2;
    let v = baselineAt(t);
    for (const { meal, peak, amplitude, descent, delay } of responses) {
      const minutes = (t - meal.atMs) / 6e4;
      if (minutes < 0 || minutes > 360) continue;
      const taper = Math.min(1, (360 - minutes) / 60);
      v +=
        taper *
        Math.min(185, meal.carbs * amplitude) *
        batemanShape(minutes, peak, 360);
      if (meal.kind === "meal" && minutes > delay) {
        v -= taper * descent * batemanShape(minutes - delay, 65, 300);
      }
    }
    for (const low of lows) {
      const dtMin = (t - low.atMs) / 6e4;
      if (dtMin < 0 || dtMin > 90) continue;
      v -= low.troughDepth * batemanShape(dtMin, low.troughMinutesOut, 90);
    }
    velocity = 0.75 * velocity + (rng() - 0.5) * 9;
    drift = 0.88 * drift + velocity;
    noise = 0.52 * noise + (rng() - 0.5) * 11;
    v += drift + noise;
    if (v < 63) v = 63 - 19 * Math.tanh((63 - v) / 19);
    chronoValues[i] = Math.round(clamp(v, 45, 300));
  }
  const chronoEntries = new Array(POINTS);
  for (let i = 0; i < POINTS; i++) {
    const t = startMs + i * FIVE_MIN_MS2;
    const sgv = chronoValues[i];
    const delta = i === 0 ? null : sgv - chronoValues[i - 1];
    const { direction: direction2, trend } = directionFromDelta(delta);
    chronoEntries[i] = {
      _id: `demo${t.toString(16)}`,
      sgv,
      date: t,
      dateString: iso2(t),
      direction: direction2,
      trend,
      device: "demo-cgm",
      type: "sgv",
      mills: t,
      delta,
    };
  }
  function sgvNear(ms) {
    const idx = clamp(Math.round((ms - startMs) / FIVE_MIN_MS2), 0, POINTS - 1);
    return chronoValues[idx];
  }
  const treatments = [];
  const ENTERED_BY = "Pump (tconnectsync)";
  for (const meal of meals) {
    treatments.push({
      _id: `demo-meal-${meal.atMs}`,
      eventType: "Combo Bolus",
      created_at: iso2(meal.atMs),
      enteredBy: ENTERED_BY,
      mills: meal.atMs,
      utcOffset: easternOffset(meal.atMs),
      insulin: meal.insulin,
      carbs: meal.carbs,
      glucose: sgvNear(meal.atMs),
    });
  }
  for (const corr of corrections) {
    treatments.push({
      _id: `demo-corr-${corr.atMs}-${corr.automatic ? "auto" : "man"}`,
      eventType: "Combo Bolus",
      created_at: iso2(corr.atMs),
      enteredBy: ENTERED_BY,
      mills: corr.atMs,
      utcOffset: easternOffset(corr.atMs),
      insulin: corr.insulin,
      carbs: null,
      glucose: Math.round(sgvNear(corr.atMs)),
      notes: corr.automatic ? "Automatic Bolus" : "Standard Bolus (Override)",
    });
  }
  for (const atMs of siteChanges) {
    treatments.push({
      _id: `demo-site-${atMs}`,
      eventType: "Site Change",
      created_at: iso2(atMs),
      enteredBy: ENTERED_BY,
      mills: atMs,
      utcOffset: easternOffset(atMs),
      notes: "",
    });
  }
  for (const atMs of sensorStarts) {
    treatments.push({
      _id: `demo-sensor-${atMs}`,
      eventType: "Sensor Start",
      created_at: iso2(atMs),
      enteredBy: ENTERED_BY,
      mills: atMs,
      utcOffset: easternOffset(atMs),
      reason: "CGM Session Joined",
    });
  }
  const BASAL_STEP_MIN = 15;
  for (let t = startMs; t <= anchorMs; t += BASAL_STEP_MIN * 6e4) {
    const bg = sgvNear(t);
    const base = basalAt(t);
    let modifier = clamp(1 + (bg - 120) / 150, 0.2, 2);
    if (bg < 70) modifier = 0;
    const rate = roundTo(base * modifier, 0.05);
    treatments.push({
      _id: `demo-basal-${t}`,
      eventType: "Temp Basal",
      created_at: iso2(t),
      enteredBy: ENTERED_BY,
      mills: t,
      utcOffset: easternOffset(t),
      rate,
      absolute: rate,
      duration: 30,
      reason: "Algorithm",
    });
  }
  treatments.sort((a, b) => b.mills - a.mills);
  const status = {
    status: "ok",
    name: "ClearSugar Demo",
    version: "demo-1.0.0",
    serverTime: iso2(anchorMs),
    apiEnabled: true,
    settings: {
      units: "mg/dl",
      timeFormat: 12,
      customTitle: "ClearSugar Demo",
      theme: "default",
      thresholds: {
        bgHigh: 250,
        bgTargetTop: 180,
        bgTargetBottom: 70,
        bgLow: 70,
      },
    },
  };
  const pumpStateAt = anchorMs - Math.round(rand(rng, 30, 240) * 1e3);
  const dia300 = DIA_HOURS * 60;
  let iob = 0;
  for (const t of treatments) {
    if (!t.insulin || t.insulin <= 0) continue;
    const ageMin = (pumpStateAt - t.mills) / 6e4;
    if (ageMin >= 0 && ageMin < dia300) {
      iob += t.insulin * Math.max(0, 1 - ageMin / dia300);
    }
  }
  const last24hInsulin = treatments
    .filter((t) => t.insulin && t.insulin > 0 && pumpStateAt - t.mills < DAY_MS)
    .reduce((s, t) => s + (t.insulin || 0), 0);
  const avgBasal =
    basalSchedule.reduce((s, e) => s + e.value, 0) / basalSchedule.length;
  const tdd = round1(last24hInsulin + avgBasal * 24);
  const pumpState = {
    device: "demo-pump",
    created_at: iso2(pumpStateAt),
    mills: pumpStateAt,
    pump: {
      clock: iso2(pumpStateAt),
      iob: {
        iob: round1(iob),
        timestamp: iso2(pumpStateAt),
        mills: pumpStateAt,
        eventCode: 66,
      },
    },
    controlIQ: {
      tdd,
      weightLb: 150,
      closedLoop: true,
      sleepSchedule: {
        startMin: 22 * 60,
        endMin: 5 * 60,
        enabled: true,
        activeDays: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
      },
      basalLimitUHr: 3,
      maxBolusU: 15,
      profileTargetMgdl: 112.5,
      serialNumber: "DEMO-0000001",
      softwareVersion: "1.0-demo",
    },
  };
  return {
    entries: chronoEntries.slice().reverse(),
    // newest first, matches Nightscout API order
    treatments,
    profile,
    status,
    pumpState,
  };
}

// demo/ui/lib/review.ts
var models = ["ml", "ensemble", "physiological", "trend", "persistence"];
var horizons = [15, 30, 60, 120, 180];
function nearest(rows, t) {
  let left = 0,
    right = rows.length - 1;
  while (left < right) {
    const mid = (left + right) >> 1;
    if (rows[mid][0] < t) left = mid + 1;
    else right = mid;
  }
  return left && t - rows[left - 1][0] <= rows[left][0] - t ? left - 1 : left;
}

// demo/ui/lib/history-paths.ts
var day = 864e5;
var step = 3e5;
function historyPaths(
  [origin, v, slope, basal, rapid, phys, raw, fold],
  horizon,
) {
  const n = horizon / 5;
  const paths = [];
  function add(model, surface, values) {
    paths.push({
      id: model,
      model,
      issue: origin,
      origin,
      surface,
      route: "",
      horizon,
      version: "history-v1",
      trained: null,
      inputTimes: null,
      points: values
        .slice(0, n)
        .map((value, i) => ({
          h: (i + 1) * 5,
          t: origin + step * (i + 1),
          v: value,
        })),
    });
  }
  add("persistence", "computed", Array(n).fill(v));
  add(
    "trend",
    "computed",
    Array.from({ length: n }, (_, i) =>
      Math.round(
        Math.max(
          40,
          Math.min(
            400,
            v + slope * 30 * (1 - Math.exp(-Math.min((i + 1) * 5, 60) / 30)),
          ),
        ),
      ),
    ),
  );
  if (phys.length === 36) add("physiological", "reconstructed", phys);
  if (raw.length === 36 && phys.length === 36) {
    const ml = raw.slice(0, n).map((value, i) => {
      if (!i || n < 3) return value;
      if (i < n - 1) return Math.round((raw[i - 1] + value + raw[i + 1]) / 3);
      const x2 = (raw[i - 1] + value) / 2;
      return x2 % 2 === 0.5 ? Math.floor(x2) : Math.round(x2);
    });
    const weight = Math.min(
      0.9,
      (horizon === 15
        ? 0.4
        : horizon === 30
          ? 0.6
          : horizon === 60
            ? 0.7
            : 0.8) +
        rapid * 0.2,
    );
    add("ml", "backtested", ml);
    add(
      "ensemble",
      "backtested",
      ml.map((value, i) => Math.round(phys[i] * (1 - weight) + value * weight)),
    );
  }
  return { origin, paths, sparse: phys.length > 0 && basal < 48 };
}

// demo/ui/lib/episodes.ts
var STEP = 3e5;
var CONSECUTIVE = 3;
function detectLowEpisodes(readings) {
  return [70, 54]
    .flatMap((threshold) => detectThreshold(readings, threshold))
    .sort((a, b) => b.start - a.start || b.threshold - a.threshold);
}
function detectHighEpisodes(readings, lows = detectLowEpisodes(readings)) {
  const recovered = lows.filter(
    (low) => low.threshold === 70 && low.ended === "recovered",
  );
  const levels = [180, 250].flatMap((threshold) =>
    detectThreshold(readings, threshold, true).map(
      ({ nadir: peak, ...episode }) => ({ ...episode, peak }),
    ),
  );
  const severe = levels.filter((episode) => episode.threshold === 250);
  for (const { nadir: peak, ...excursion } of detectThreshold(
    readings,
    250,
    true,
    1,
  )) {
    const low = recovered.find(
      (low2) =>
        low2.end <= excursion.start && excursion.start - low2.end <= 180 * 6e4,
    );
    if (!low) continue;
    const sustained = severe.find(
      (episode) =>
        episode.start >= excursion.start && episode.start < excursion.end,
    );
    if (sustained) sustained.reboundFrom = low.start;
    else
      levels.push({
        ...excursion,
        peak,
        reboundFrom: low.start,
        briefRebound: true,
      });
  }
  return levels.sort((a, b) => b.start - a.start || b.threshold - a.threshold);
}
function detectThreshold(
  readings,
  threshold,
  high = false,
  consecutive = CONSECUTIVE,
) {
  const episodes = [];
  let start2 = null;
  let previous = null;
  let firstRecovery = null;
  let low = 0;
  let confirmed = false;
  let nadir = high ? -Infinity : Infinity;
  function finish(end2, ended) {
    if (confirmed && start2 != null) {
      episodes.push({
        threshold,
        start: start2,
        end: end2,
        nadir,
        duration: (end2 - start2) / 6e4,
        ended,
      });
    }
    start2 = null;
    low = 0;
    confirmed = false;
    nadir = high ? -Infinity : Infinity;
    firstRecovery = null;
  }
  for (const { t, v } of readings) {
    if (previous != null && t !== previous + STEP)
      finish(firstRecovery ?? previous + STEP, "gap");
    if (high ? v > threshold : v < threshold) {
      start2 ??= t;
      firstRecovery = null;
      low++;
      confirmed ||= low >= consecutive;
      nadir = high ? Math.max(nadir, v) : Math.min(nadir, v);
    } else if (confirmed) {
      firstRecovery ??= t;
      if ((t - firstRecovery) / STEP + 1 >= CONSECUTIVE)
        finish(firstRecovery, "recovered");
    } else {
      finish(t, "recovered");
    }
    previous = t;
  }
  if (previous != null) finish(firstRecovery ?? previous + STEP, "open");
  return episodes;
}

// demo/ui/lib/timeline.ts
var TIMELINE_STEP = 5 * 6e4;
var HOUR2 = 12 * TIMELINE_STEP;
var ALIGN_BEFORE = 60;
var ALIGN_AFTER = 180;
var lanes = {
  glucose: {
    name: "Sensor glucose",
    unit: "mg/dL",
    cadence: "5-minute readings",
  },
  forecast: {
    name: "Simulated forecasts",
    unit: "mg/dL",
    cadence: "Scheduled forecasts at their target times",
  },
  basal: {
    name: "Delivered basal and profile",
    unit: "U/h",
    cadence: "5-minute pump records",
  },
  bolus: { name: "Boluses", unit: "U", cadence: "At pump completion" },
  carbs: { name: "Carbohydrate", unit: "g", cadence: "By entry time" },
  iob: {
    name: "Estimated insulin on board",
    unit: "U",
    cadence: "By pump cycle",
  },
  ciq: {
    name: "Control-IQ cycles",
    unit: "mg/dL",
    cadence: "Pump prediction at +30 min, unverified",
  },
  heartRate: { name: "Heart rate", unit: "bpm", cadence: "5-minute averages" },
  steps: { name: "Steps", unit: "steps", cadence: "5-minute totals" },
  activeEnergy: {
    name: "Active energy",
    unit: "kcal",
    cadence: "HealthKit totals",
  },
  restingHeartRate: {
    name: "Resting heart rate",
    unit: "bpm",
    cadence: "HealthKit readings",
  },
  workout: {
    name: "Workouts",
    unit: "min",
    cadence: "Minutes in each 5-minute bin",
  },
  sleep: {
    name: "Sleep",
    unit: "min",
    cadence: "Minutes in each 5-minute bin",
  },
};
var laneIds = Object.keys(lanes);
var activityIds = [
  "heartRate",
  "steps",
  "workout",
  "sleep",
  "activeEnergy",
  "restingHeartRate",
];
var presets = {
  daily: { name: "Daily", span: 24 * HOUR2, lanes: laneIds },
  meal: {
    name: "Meal response",
    span: 6 * HOUR2,
    lanes: ["glucose", "forecast", "carbs", "bolus", "iob", "basal"],
  },
  overnight: {
    name: "Overnight",
    span: 10 * HOUR2,
    lanes: ["glucose", "basal", "ciq", "iob", "heartRate", "sleep"],
  },
  exercise: {
    name: "Exercise and recovery",
    span: 18 * HOUR2,
    lanes: ["glucose", "workout", "heartRate", "steps", "basal", "ciq", "iob"],
  },
  illness: {
    name: "Illness",
    span: 7 * 24 * HOUR2,
    lanes: ["glucose", "basal", "bolus", "steps", "sleep"],
  },
  failure: {
    name: "Prediction review",
    span: 12 * HOUR2,
    lanes: ["glucose", "forecast", "ciq", "basal", "carbs"],
  },
};
function alignGlucose(readings, anchors) {
  const slots = new Map(readings.map((row) => [row.t, row.v]));
  const offsets = Array.from(
    { length: 1 + (ALIGN_BEFORE + ALIGN_AFTER) / 5 },
    (_, index) => index * 5 - ALIGN_BEFORE,
  );
  const traces = anchors.map((t) => ({
    t,
    values: offsets.map(
      (offset) =>
        slots.get(
          Math.round(t / TIMELINE_STEP) * TIMELINE_STEP +
            (offset / 5) * TIMELINE_STEP,
        ) ?? null,
    ),
  }));
  const stats = offsets.map((offset, index) => {
    const values = traces
      .flatMap((trace) => trace.values[index] ?? [])
      .sort((a, b) => a - b);
    const count2 = values.length;
    const middle = Math.floor(count2 / 2);
    const v =
      count2 === 0
        ? null
        : count2 % 2
          ? values[middle]
          : (values[middle - 1] + values[middle]) / 2;
    return { t: offset, v, count: count2 };
  });
  return { offsets, traces, stats };
}
function visibleWindow(from, to, center, span) {
  const width = Math.min(span, to - from);
  const start2 = Math.max(from, Math.min(to - width, center - width / 2));
  return [start2, start2 + width];
}

// demo/ui/lib/local-time.ts
var ZONE = "America/New_York";
var parts = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
function wall(t) {
  const p = Object.fromEntries(
    parts.formatToParts(t).map((x2) => [x2.type, x2.value]),
  );
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    hour: Number(p.hour),
    minute: Number(p.minute),
    utc: Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute),
  };
}
function zonedTime(date2, hour, minute2 = 0) {
  const [y, m, d] = date2.split("-").map(Number);
  const target = Date.UTC(y, m - 1, d, hour, minute2);
  let t = target;
  for (let i = 0; i < 3; i++) t += target - wall(t).utc;
  return t;
}
var localDate = (t) => wall(t).date;
function addDays(date2, days) {
  return new Date(Date.parse(`${date2}T00:00:00Z`) + days * 864e5)
    .toISOString()
    .slice(0, 10);
}

// demo/simulation.ts
var end = Date.parse("2025-06-15T04:00Z");
var start = end - 14 * day;
var dates = Array.from({ length: 14 }, (_, i) => localDate(start + i * day));
var mean = (x2) => x2.reduce((a, b) => a + b, 0) / x2.length;
var time = (t) =>
  new Date(t).toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
var at = (t) => Math.max(0, Math.min(4031, Math.round((t - start) / step)));
var bound = (n) => Math.round(Math.min(340, Math.max(40, n)));
var perModel = (fn) => Object.fromEntries(models.map((m) => [m, fn(m)]));
function simulate(seed) {
  const data = buildDataset(seed, end - step);
  const glucose = data.entries
    .slice()
    .reverse()
    .map((e) => ({ t: e.date, v: e.sgv }));
  const lows = detectLowEpisodes(glucose),
    highs = detectHighEpisodes(glucose, lows);
  const episodes = [...lows, ...highs].sort((a, b) => b.start - a.start);
  const events = [];
  const basal = [];
  for (const t of data.treatments.slice().reverse()) {
    if (t.carbs) events.push([t.mills, "c", t.carbs]);
    if (t.insulin) events.push([t.mills, "i", t.insulin]);
    if (t.eventType === "Temp Basal")
      basal.push({ t: t.mills, v: t.rate ?? 0 });
  }
  const meals = events.filter((e) => e[1] === "c");
  const rows = glucose.map(({ t, v }, i) => {
    const slope = (v - glucose[Math.max(0, i - 3)].v) / 15;
    const slow = (v - glucose[Math.max(0, i - 6)].v) / 30;
    const offsets = Array.from({ length: 36 }, (_, k) => (k + 1) * 5);
    return [
      t,
      v,
      slope,
      48,
      0,
      offsets.map((h) => bound(120 + (v - 120) * Math.exp(-h / 85))),
      offsets.map((h) =>
        bound(v + (slope + slow) * 10 * (1 - Math.exp(-h / 20))),
      ),
      0,
    ];
  });
  const cache = /* @__PURE__ */ new Map();
  function estimates(h) {
    if (!cache.has(h))
      cache.set(
        h,
        rows.map((row) =>
          Object.fromEntries(
            historyPaths(row, h).paths.map((p) => [p.model, p.points.at(-1).v]),
          ),
        ),
      );
    return cache.get(h);
  }
  function frame(date2) {
    const from = zonedTime(date2, 0);
    return {
      start: from,
      end: from + day,
      rows: rows.filter(
        (r) => r[0] >= from - 36 * step && r[0] < from + day + 48 * step,
      ),
      events,
    };
  }
  const indexes = rows.map((_, i) => i);
  function errors(h, from = 0) {
    const pred = estimates(h);
    return indexes.slice(from, rows.length - h / 5).map((i) => ({
      i,
      t: rows[i][0],
      errors: perModel((m) => pred[i][m] - rows[i + h / 5][1]),
    }));
  }
  function summary(matches, m) {
    const e = matches.map((p) => p.errors[m]);
    const bins = Array.from({ length: 24 }, (_, hour) => {
      const sorted = matches
        .filter((p) => Math.floor(p.i / 12) % 24 === hour)
        .sort((a, b) => a.errors[m] - b.errors[m]);
      if (!sorted.length) return null;
      const q = [0.1, 0.25, 0.5, 0.75, 0.9].map(
        (f) => sorted[Math.round((sorted.length - 1) * f)],
      );
      return {
        n: sorted.length,
        p: q.map((x2) => x2.errors[m]),
        examples: [q[0].t, q[2].t, q[4].t],
      };
    });
    return {
      n: e.length,
      mae: mean(e.map(Math.abs)),
      bias: mean(e),
      rmse: Math.sqrt(mean(e.map((x2) => x2 * x2))),
      low: e.filter((x2) => x2 < -20).length,
      high: e.filter((x2) => x2 > 20).length,
      bins,
    };
  }
  function profile(period, h) {
    const from = period === "week" ? 2016 : 0;
    const samples = errors(h, from);
    const hourly = [
      () => true,
      (s) => s > 1,
      (s) => s < -1,
      (s) => Math.abs(s) <= 1,
    ].map((test) => {
      const subset = samples.filter((p) => test(rows[p.i][2]));
      return subset.length ? perModel((m) => summary(subset, m)) : null;
    });
    const matrix = {};
    const context = rows.map(([t], i) => {
      const keys = ["all"];
      if (i % 288 < 72) keys.push("night");
      for (const kind of ["i", "c"]) {
        const last = events.findLast((e) => e[1] === kind && e[0] <= t);
        if (last) {
          const age = (t - last[0]) / 6e4;
          if (age < 180)
            keys.push(
              kind + (age < 30 ? 0 : age < 60 ? 30 : age < 120 ? 60 : 120),
            );
        }
      }
      return keys;
    });
    for (const minutes of horizons) {
      const groups = {};
      for (const p of errors(minutes, from))
        for (const key of context[p.i]) (groups[key] ??= []).push(p);
      matrix[minutes] = {};
      for (const [key, group] of Object.entries(groups)) {
        matrix[minutes][key] = {
          n: group.length,
          models: perModel((m) => {
            const e = group.map((p) => p.errors[m]);
            return {
              mae: mean(e.map(Math.abs)),
              bias: mean(e),
              example: group.reduce((a, b) =>
                Math.abs(a.errors[m]) >= Math.abs(b.errors[m]) ? a : b,
              ).t,
            };
          }),
        };
      }
    }
    function level(threshold) {
      const episodes2 = lows.filter(
        (l) => l.threshold === threshold && at(l.start) >= from,
      );
      const eligible = episodes2.filter(
        (l) => at(l.start) >= from + h / 5 && at(l.start) <= samples.at(-1).i,
      );
      const opportunities = samples.filter((s) => rows[s.i][1] >= threshold);
      return {
        total: episodes2.length,
        opportunities: opportunities.length,
        models: perModel((m) => {
          const flags = opportunities.filter(
            (p) => estimates(h)[p.i][m] < threshold,
          );
          const caught = [],
            missed = [],
            leads = [];
          for (const l of eligible) {
            const warning = flags.find(
              (p) => p.t < l.start && p.t + h * 6e4 >= l.start,
            );
            if (warning) {
              caught.push(warning.t);
              leads.push((l.start - warning.t) / 6e4);
            } else missed.push(l.start - h * 6e4);
          }
          const falseFlags = flags
            .filter(
              (p) =>
                !episodes2.some(
                  (l) => p.t < l.start && p.t + h * 6e4 >= l.start,
                ),
            )
            .map((p) => p.t);
          leads.sort((a, b) => a - b);
          return {
            hit: caught.length,
            miss: missed.length,
            false: falseFlags.length,
            lead: leads.length
              ? (leads[Math.floor(leads.length / 2)] +
                  leads[Math.floor((leads.length - 1) / 2)]) /
                2
              : null,
            early: leads.filter((n) => n >= 15).length,
            examples: [caught, missed, falseFlags].map((a) =>
              a.sort((a2, b) => b - a2).slice(0, 4),
            ),
          };
        }),
      };
    }
    return { hourly, matrix, levels: { 70: level(70), 54: level(54) } };
  }
  function timeline() {
    const lanes2 = Object.fromEntries(
      laneIds.map((id) => [id, { points: [] }]),
    );
    const series = (model) =>
      glucose.slice(6).map(({ t }, i) => ({ t, v: estimates(30)[i][model] }));
    lanes2.glucose = { points: glucose };
    lanes2.forecast = {
      points: series("ensemble").map((p) => ({ ...p, group: "ensemble" })),
    };
    lanes2.ciq = { points: [], collected: false };
    lanes2.iob = {
      points: iobSeries(
        data.treatments,
        data.profile,
        start,
        end - step,
        step,
      ).map((p) => ({ t: p.ms, v: p.units })),
    };
    const schedule = data.profile.store[data.profile.defaultProfile].basal;
    lanes2.basal = {
      points: glucose.map(({ t }, i) => ({ t, v: basal[Math.floor(i / 3)].v })),
      secondary: glucose.map(({ t }, i) => ({
        t,
        v: schedule.findLast((b) => b.timeAsSeconds <= (i % 288) * 300).value,
      })),
    };
    const activity = (fn) => ({
      collected: true,
      points: glucose.map(({ t }, i) => ({ t, v: fn(i) })),
    });
    const exercise = (i) =>
      i % 288 >= 190 && i % 288 < 200 && Math.floor(i / 288) % 2 === 0;
    lanes2.heartRate = activity((i) =>
      Math.round(75 + 9 * Math.sin(i * 0.21) + (exercise(i) ? 48 : 0)),
    );
    lanes2.steps = activity((i) =>
      i % 288 < 78
        ? 0
        : exercise(i)
          ? 410
          : Math.round(24 + 23 * Math.cos(i * 0.17)),
    );
    lanes2.activeEnergy = activity((i) =>
      Math.round(lanes2.steps.points[i].v * 0.05),
    );
    lanes2.workout = activity((i) => (exercise(i) ? 5 : 0));
    lanes2.sleep = activity((i) => (i % 288 < 76 || i % 288 >= 274 ? 5 : 0));
    lanes2.restingHeartRate = activity((i) =>
      Math.round(60 + 3 * Math.sin(i / 36)),
    );
    lanes2.carbs = { points: meals.map(([t, , v]) => ({ t, v })) };
    lanes2.bolus = {
      points: events.filter((e) => e[1] === "i").map(([t, , v]) => ({ t, v })),
    };
    return {
      from: start,
      to: end - step,
      lanes: lanes2,
      reconstruction: {
        points: series("persistence"),
        secondary: series("trend"),
      },
      meals: meals.map((e) => e[0]),
      lows: lows.filter((e) => e.threshold === 70).map((e) => e.start),
    };
  }
  return {
    data,
    glucose,
    events,
    meals,
    rows,
    lows,
    episodes,
    profile,
    frame,
    estimates,
    errors,
    summary,
    timeline,
  };
}

// src/lib/chart-series.ts
function runs(points, time2, limit) {
  const groups = [];
  points.forEach((p, i) => {
    if (!i || time2(p) - time2(points[i - 1]) > limit) groups.push([]);
    groups[groups.length - 1].push(p);
  });
  return groups;
}

// demo/ui/today/glucose-chart.tsx
import { useEffect, useId, useRef, useState } from "react";
var clock = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "numeric",
  minute: "2-digit",
});
var STEP2 = 3e5;
function useWidth(initial = 760) {
  const box = useRef(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.round(entry.contentRect.width)),
    );
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  return { box, width };
}
var LEFT = 36;
var rightPad = (narrow) => (narrow ? 10 : 24);
function GlucoseChart({
  from,
  to,
  readings,
  lines,
  band,
  bandColor,
  errors,
  now,
  edge,
  episodes,
  label: label3,
  readout,
  height: fixed,
}) {
  const id = useId();
  const { box, width } = useWidth();
  const [hover, setHover] = useState(null);
  const narrow = width < 520;
  const height = fixed ?? (narrow ? 250 : 310);
  const strip = errors != null ? 20 : 0;
  const left = LEFT,
    right = Math.max(left + 20, width - rightPad(narrow));
  const top2 = 12,
    bottom = height - 26 - strip;
  const values = [
    ...readings.map((p) => p.v),
    ...lines.flatMap((l) => l.points.map((p) => p.v)),
    ...(band ?? []).map((p) => p.high),
  ];
  const max = Math.ceil((Math.max(250, ...values) + 15) / 25) * 25;
  const x2 = (t) => left + ((t - from) / (to - from)) * (right - left);
  const y = (v) =>
    bottom -
    ((Math.max(39, Math.min(max, v)) - 39) / (max - 39)) * (bottom - top2);
  const ticks = [54, 70, 100, 140, 180, 250, 300, 350, 400].filter(
    (v) => v <= max,
  );
  const n = narrow ? 4 : 7;
  const times = Array.from({ length: n }, (_, i) =>
    i === n - 1
      ? to
      : from +
        (i * (to - from === 287 * STEP2 ? 288 * STEP2 : to - from)) / (n - 1),
  );
  const path = (points) =>
    points
      .map(
        (p, i) =>
          `${i && p.t - points[i - 1].t < 1.5 * STEP2 ? "L" : "M"}${x2(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`,
      )
      .join(" ");
  const pick = (clientX, rect) => {
    const t =
      from + ((clientX - rect.left - left) / (right - left)) * (to - from);
    return t < from || t > to ? null : Math.round(t / STEP2) * STEP2;
  };
  return (
    <div ref={box} className="ci-chart td-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        height={height}
        width="100%"
        role="img"
        aria-label={label3}
        onPointerMove={
          readout
            ? (e) =>
                setHover(
                  pick(e.clientX, e.currentTarget.getBoundingClientRect()),
                )
            : void 0
        }
        onPointerLeave={readout ? () => setHover(null) : void 0}
      >
        <defs>
          <clipPath id={`${id}c`}>
            <rect
              x={left}
              y={top2}
              width={right - left}
              height={bottom - top2}
            />
          </clipPath>
        </defs>
        <rect
          x={left}
          y={top2}
          width={right - left}
          height={bottom - top2}
          fill="var(--ci-plot)"
        />
        <rect
          x={left}
          y={y(180)}
          width={right - left}
          height={y(70) - y(180)}
          fill="var(--ci-range)"
          opacity=".1"
        />
        {ticks.map((v) => (
          <g key={v}>
            <line
              x1={left}
              x2={right}
              y1={y(v)}
              y2={y(v)}
              stroke={
                v === 70 || v === 180 ? "var(--ci-range)" : "var(--ci-line)"
              }
              opacity=".5"
            />
            <text x={left - 6} y={y(v) + 3} textAnchor="end">
              {v}
            </text>
          </g>
        ))}
        {times.map((t, i) => (
          <g key={i}>
            <line
              x1={x2(t)}
              x2={x2(t)}
              y1={top2}
              y2={bottom}
              stroke="var(--ci-line)"
              opacity=".35"
            />
            <text
              x={x2(t)}
              y={bottom + 17}
              textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
            >
              {clock.format(t)}
            </text>
          </g>
        ))}
        <g clipPath={`url(#${id}c)`}>
          {band &&
            runs(band, (p) => p.t, 1.5 * STEP2 - 1).map((band2) =>
              band2.length === 1 ? (
                <line
                  key={band2[0].t}
                  x1={x2(band2[0].t)}
                  x2={x2(band2[0].t)}
                  y1={y(band2[0].low)}
                  y2={y(band2[0].high)}
                  stroke={bandColor ?? "var(--ci-muted)"}
                />
              ) : (
                <path
                  key={band2[0].t}
                  fill={bandColor ?? "var(--ci-muted)"}
                  opacity=".16"
                  d={`${band2.map((p, i) => `${i ? "L" : "M"}${x2(p.t)} ${y(p.high)}`).join(" ")} ${band2
                    .slice()
                    .reverse()
                    .map((p) => `L${x2(p.t)} ${y(p.low)}`)
                    .join(" ")} Z`}
                />
              ),
            )}
          {lines.map((l) => {
            const last = l.points.findLast((p) => p.t >= from && p.t <= to);
            return (
              <g key={l.key} opacity={l.opacity ?? 1}>
                <path
                  d={path(l.points)}
                  fill="none"
                  stroke={l.color}
                  strokeWidth={l.width ?? 2}
                  strokeDasharray={l.dash}
                  strokeLinecap="round"
                />
                {last && (
                  <circle
                    cx={x2(last.t)}
                    cy={y(last.v)}
                    r="3"
                    fill={l.hollow ? "var(--ci-plot)" : l.color}
                    stroke={l.color}
                  >
                    <title>{l.label ?? l.key}</title>
                  </circle>
                )}
              </g>
            );
          })}
          {episodes?.map((e) => (
            <a key={e.href} href={e.href} aria-label={e.label}>
              <path
                d={`M${x2(e.t) - 5} ${y(e.v)}l5 -5 5 5 -5 5Z`}
                fill="var(--ci-plot)"
                stroke="var(--ci-ink)"
                strokeWidth="2"
              >
                <title>{e.label}</title>
              </path>
            </a>
          ))}
          {edge && edge.t >= from && edge.t <= to && (
            <line
              x1={x2(edge.t)}
              x2={x2(edge.t)}
              y1={top2}
              y2={bottom}
              stroke="var(--ci-muted)"
              strokeDasharray="5 3"
            >
              <title>{edge.label}</title>
            </line>
          )}
          <path
            d={path(readings)}
            fill="none"
            stroke="var(--ci-ink)"
            strokeWidth="2"
          />
          {readings.map(
            (p, i) =>
              (!i || p.t - readings[i - 1].t >= 1.5 * STEP2) && (
                <circle
                  key={p.t}
                  cx={x2(p.t)}
                  cy={y(p.v)}
                  r="2"
                  fill="var(--ci-ink)"
                />
              ),
          )}
          {now != null && now >= from && now <= to && (
            <line
              x1={x2(now)}
              x2={x2(now)}
              y1={top2}
              y2={bottom}
              stroke="var(--ci-muted)"
              strokeDasharray="3 3"
            />
          )}
          {hover != null && (
            <line
              x1={x2(hover)}
              x2={x2(hover)}
              y1={top2}
              y2={bottom}
              stroke="var(--ci-ink)"
              opacity=".4"
            />
          )}
        </g>
        {edge && edge.t >= from && edge.t <= to && (
          <text
            x={Math.max(left + 4, Math.min(right - 4, x2(edge.t) - 4))}
            y={top2 + 12}
            textAnchor={x2(edge.t) - left < 135 ? "start" : "end"}
          >
            {edge.label}
          </text>
        )}
        {errors && (
          <g aria-label="Absolute error above 30 mg/dL">
            <line
              x1={left}
              x2={right}
              y1={bottom + 25}
              y2={bottom + 25}
              stroke="var(--ci-line)"
            />
            {errors.map((e) => (
              <line
                key={e.t}
                x1={x2(e.t)}
                x2={x2(e.t)}
                y1={bottom + 26}
                y2={bottom + 37}
                stroke="var(--ci-muted)"
                strokeWidth="3"
              />
            ))}
          </g>
        )}
      </svg>
      {errors && (
        <small>
          {errors.length} targets missed by over 30 mg/dL · marks can overlap
        </small>
      )}
      {hover != null && readout && (
        <div
          className="td-bubble"
          role="status"
          style={{ left: Math.max(80, Math.min(width - 80, x2(hover))) }}
        >
          {readout(hover)}
        </div>
      )}
    </div>
  );
}

// demo/ui/lib/replay.ts
var MINUTE = 6e4;
var STEP3 = 5 * MINUTE;
var BEFORE = 120 * MINUTE;
var MODEL_STYLE = {
  ensemble: {
    label: "Ensemble",
    color: "ensemble",
    dash: "",
    marker: "circle",
  },
  ml: { label: "Smoothed trend", color: "ml", dash: "8 4", marker: "diamond" },
  physiological: {
    label: "Mean reversion",
    color: "physio",
    dash: "10 3 2 3",
    marker: "square",
  },
  "control-iq": {
    label: "Control-IQ",
    color: "ciq",
    dash: "1 4",
    marker: "open",
  },
  persistence: {
    label: "Persistence",
    color: "persistence",
    dash: "4 4",
    marker: "tick",
  },
  trend: {
    label: "Trend",
    color: "trend",
    dash: "6 2 1 2",
    marker: "triangle",
  },
  lgbm_act: {
    label: "LightGBM + activity",
    color: "ml",
    dash: "8 2 2 2",
    marker: "open",
  },
};
function modelStyle(model) {
  return (
    MODEL_STYLE[modelKey(model)] ?? {
      label: model,
      color: "persistence",
      dash: "4 4",
      marker: "open",
    }
  );
}
function modelKey(model) {
  if (model === "lightgbm-onnx" || model === "lgbm") return "ml";
  if (model === "physio") return "physiological";
  if (model === "ciq") return "control-iq";
  return model;
}

// demo/ui/review/workspace.tsx
import { useRef as useRef3, useState as useState5 } from "react";

// demo/ui/review/profile.tsx
import { useState as useState2 } from "react";
var count = (v) => v.toLocaleString("en-US");
var sign = (v) => (v > 0 ? "+" : "") + Number(v.toFixed(1));
var hourName = (h) => (h % 12 || 12) + (h < 12 ? " am" : " pm");
function ModelSelect({ value, onChange, label: label3 }) {
  return (
    <label>
      {label3}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {models.map((m) => (
          <option value={m} key={m}>
            {modelStyle(m).label}
          </option>
        ))}
      </select>
    </label>
  );
}
function ErrorProfile({ data, model, onModel, open, horizon }) {
  const [hour, setHour] = useState2(12);
  const s = data[model],
    bin = s.bins[hour];
  const cap = Math.max(
    20,
    Math.ceil(
      Math.max(
        ...models.flatMap((m) =>
          data[m].bins.flatMap((b) => (b ? b.p.map(Math.abs) : [])),
        ),
      ) / 20,
    ) * 20,
  );
  const x2 = (i) => 45 + 32 * (i + 0.5),
    y = (v) => 138 - (106 * v) / cap;
  const segments = [];
  s.bins.forEach((b, i) => {
    if (b) {
      if (!s.bins[i - 1]) segments.push([]);
      segments.at(-1).push(i);
    }
  });
  const ranking = [...models].sort((a, b) => data[a].mae - data[b].mae);
  const max = data[ranking[4]].mae;
  const bias = s.bias;
  return (
    <>
      <div className="rv-stats">
        <div>
          <small>Average miss</small>
          <b>{s.mae.toFixed(1)} mg/dL</b>
        </div>
        <div>
          <small>Average direction</small>
          <b>
            {Math.abs(bias) < 0.05
              ? "Centered"
              : Math.abs(bias).toFixed(1) + (bias < 0 ? " low" : " high")}
          </b>
        </div>
        <div>
          <small>Over 20 too low</small>
          <b className="rv-low">{((100 * s.low) / s.n).toFixed(1)}%</b>
        </div>
        <div>
          <small>Over 20 too high</small>
          <b className="rv-high">{((100 * s.high) / s.n).toFixed(1)}%</b>
        </div>
      </div>
      <div className="rv-columns">
        <div>
          <h2>When does {modelStyle(model).label} miss?</h2>
          <p>
            Forecast minus sensor reading, in mg/dL. Narrow bands indicate
            consistent errors. A median near zero means little median bias. Drag
            across the hours to find examples.
          </p>
          <div className="rv-legend">
            <span>━ Median</span>
            <span className="rv-mid">▰ Middle 50%</span>
            <span className="rv-outer">▰ Middle 80%</span>
          </div>
          <svg
            className="rv-profile"
            viewBox="0 0 830 290"
            role="img"
            aria-label="Hourly distribution of signed forecast errors"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              selectHour(e);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) selectHour(e);
            }}
          >
            <rect
              x="45"
              y="22"
              width="768"
              height="116"
              fill="var(--high)"
              opacity=".08"
            />
            <rect
              x="45"
              y="138"
              width="768"
              height="116"
              fill="var(--low)"
              opacity=".08"
            />
            <text x="45" y="16" style={{ fill: "var(--high)" }}>
              Too high
            </text>
            <text
              x="813"
              y="249"
              textAnchor="end"
              style={{ fill: "var(--low)" }}
            >
              Too low
            </text>
            {[-1, -0.5, 0, 0.5, 1].map((d) => (
              <g key={d}>
                <text x="39" y={y(d * cap) + 5} textAnchor="end">
                  {sign(d * cap)}
                </text>
                <line
                  x1={45}
                  x2={813}
                  y1={y(d * cap)}
                  y2={y(d * cap)}
                  stroke="var(--ci-line)"
                />
              </g>
            ))}
            {segments.map((ids) => (
              <g key={ids[0]}>
                {[0, 1].map((q) => (
                  <polygon
                    key={q}
                    fill="var(--teal)"
                    opacity={q ? 0.38 : 0.18}
                    points={[
                      ...ids.map((i) => [x2(i), y(s.bins[i].p[q])]),
                      ...ids
                        .slice()
                        .reverse()
                        .map((i) => [x2(i), y(s.bins[i].p[4 - q])]),
                    ].join(" ")}
                  />
                ))}
                {ids.length === 1 && (
                  <circle
                    cx={x2(ids[0])}
                    cy={y(s.bins[ids[0]].p[2])}
                    r="4"
                    fill="var(--ci-ink)"
                  />
                )}
                <polyline
                  fill="none"
                  stroke="var(--ci-ink)"
                  strokeWidth="3"
                  points={ids.map((i) => [x2(i), y(s.bins[i].p[2])]).join(" ")}
                />
              </g>
            ))}
            <line
              x1="45"
              x2="813"
              y1="138"
              y2="138"
              stroke="var(--ci-muted)"
              strokeDasharray="5 4"
            />
            {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => (
              <text key={h} x={x2(h)} y={279} textAnchor="middle">
                {hourName(h)}
              </text>
            ))}
            <rect
              x={x2(hour) - 16}
              width="32"
              y="22"
              height="232"
              fill="var(--ci-ink)"
              opacity=".09"
            />
            {bin && (
              <circle
                cx={x2(hour)}
                cy={y(bin.p[2])}
                r="6"
                fill="var(--ci-ink)"
                stroke="var(--ci-panel)"
                strokeWidth="2"
              />
            )}
          </svg>
          <div className="rv-row">
            <label>
              Forecast hour · ET
              <select value={hour} onChange={(e) => setHour(+e.target.value)}>
                {s.bins.map((b, h) => (
                  <option key={h} value={h}>
                    {hourName(h)}
                  </option>
                ))}
              </select>
            </label>
            {bin ? (
              <div>
                <strong>Median {sign(bin.p[2])} mg/dL</strong>
                <br />
                <small>
                  Middle 80% from {sign(bin.p[0])} to {sign(bin.p[4])} ·{" "}
                  {count(bin.n)} forecasts
                </small>
              </div>
            ) : (
              <p>No matched outcomes at this hour.</p>
            )}
          </div>
          {bin && (
            <div className="rv-row rv-examples">
              <b>Replay an example</b>
              {["Lower estimate", "Typical", "Higher estimate"].map(
                (title, i) => (
                  <button key={title} onClick={() => open(bin.examples[i])}>
                    {title} · {sign(bin.p[i * 2])}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
        <aside>
          <h2>Average miss at +{horizon} min</h2>
          <p>
            Bars span 0–{max.toFixed(1)} mg/dL. Lower is better. Select a model
            to see its error profile.
          </p>
          {ranking.map((m) => (
            <button
              key={m}
              className="rv-rank"
              aria-pressed={model === m}
              onClick={() => onModel(m)}
            >
              <span>{modelStyle(m).label}</span>
              <b>{data[m].mae.toFixed(2)}</b>
              <i style={{ width: (100 * data[m].mae) / (max || 1) + "%" }} />
            </button>
          ))}
          <p>
            {count(s.n)} matched outcomes per model. The same sensor readings
            are used for all five.
          </p>
          <details>
            <summary>How the scores work</summary>
            <p>
              Each forecast uses the nearest reading within 150 seconds of its
              target. Percentiles describe earlier errors. Overlapping forecasts
              share readings. The 20 mg/dL threshold is descriptive.
            </p>
            <p>
              Weekly ML fits use up to 90 prior days with the last week reserved
              for validation. Historical pump settings and arrival times are
              approximate. Control-IQ is excluded because its horizon is
              unverified.
            </p>
            <div className="ci-table">
              <table>
                <thead>
                  <tr>
                    <th>Model</th>
                    <th>Bias</th>
                    <th>RMSE</th>
                  </tr>
                </thead>
                <tbody>
                  {ranking.map((m) => (
                    <tr key={m}>
                      <td>{modelStyle(m).label}</td>
                      <td>{sign(data[m].bias)}</td>
                      <td>{data[m].rmse.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </aside>
      </div>
    </>
  );
  function selectHour(e) {
    const box = e.currentTarget.getBoundingClientRect();
    setHour(
      Math.max(
        0,
        Math.min(
          23,
          Math.floor((((e.clientX - box.left) * 830) / box.width - 45) / 32),
        ),
      ),
    );
  }
}

// demo/ui/review/player.tsx
import {
  useEffect as useEffect2,
  useRef as useRef2,
  useState as useState3,
} from "react";
var fmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});
var clock2 = (t) => fmt.format(t);
var minute = 6e4;
function Player({
  frame,
  cursor,
  model,
  horizon,
  move,
  setModel,
  setHorizon,
  dates: dates2,
  loadDate,
}) {
  const [other, setOther] = useState3("persistence");
  const [reveal, setReveal] = useState3(false);
  const drag = useRef2(null);
  const chart = useRef2(null);
  useEffect2(() => {
    const node = chart.current;
    if (!node) return;
    const wheel = (e) => {
      if (!e.shiftKey && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) return;
      e.preventDefault();
      const index =
        nearest(frame.rows, cursor) + Math.sign(e.deltaX || e.deltaY);
      const target2 = frame.rows[index]?.[0];
      if (target2 >= frame.start && target2 < frame.end) move(target2);
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [cursor, frame, move]);
  const { rows, start: start2, end: end2, events } = frame;
  const first = rows.findIndex((r) => r[0] >= start2),
    last = rows.findLastIndex((r) => r[0] < end2);
  const idx = nearest(rows, cursor),
    row = rows[idx],
    t = row[0],
    date2 = localDate(t),
    di = dates2.indexOf(date2);
  const { paths, sparse } = historyPaths(row, horizon);
  const path = paths.find((p) => p.model === model);
  const reference = paths.find((p) => p.model === other && other !== model);
  const target = t + horizon * minute,
    actual = rows[nearest(rows, target)];
  const outcome =
    reveal && Math.abs(actual[0] - target) <= 15e4 ? actual[1] : null;
  const span = 120 + horizon + 15,
    from = t - 120 * minute,
    to = from + span * minute;
  const shown = rows.filter((r) => r[0] >= from && r[0] <= (reveal ? to : t));
  const treatments = events.filter(
    (e) => e[0] >= from && e[0] <= (reveal ? to : t),
  );
  const max = Math.max(
    200,
    Math.ceil(
      (Math.max(
        ...shown.map((r) => r[1]),
        ...paths.flatMap((p) => p.points.map((v) => v.v)),
      ) +
        10) /
        50,
    ) * 50,
  );
  const x2 = (ts) => 48 + ((ts - from) * 812) / (span * minute),
    y = (v) => 260 - (v * 228) / max;
  const trace = (data) =>
    data
      .map(
        ([ts, v], i) =>
          (i && ts - data[i - 1][0] < 45e4 ? "L" : "M") + x2(ts) + " " + y(v),
      )
      .join(" ");
  const change = (i) => move(rows[Math.max(first, Math.min(last, i))][0]);
  const step2 = (delta) => {
    if (idx + delta < first && di > 0) loadDate(dates2[di - 1], "last");
    else if (idx + delta > last && di < dates2.length - 1)
      loadDate(dates2[di + 1], "first");
    else change(idx + delta);
  };
  const select = (p, color2, dashed) =>
    p && (
      <g>
        <polyline
          stroke={color2}
          strokeWidth={dashed ? 2.5 : 4}
          strokeDasharray={dashed ? "6 5" : void 0}
          fill="none"
          points={[
            [x2(t), y(row[1])],
            ...p.points.map((v) => [x2(v.t), y(v.v)]),
          ].join(" ")}
        />
        <circle cx={x2(target)} cy={y(p.points.at(-1).v)} fill={color2} r="5" />
      </g>
    );
  const headline = path?.points.at(-1)?.v;
  const error = outcome != null && headline != null ? headline - outcome : null;
  return (
    <>
      <div className="rv-row rv-controls">
        <ModelSelect
          label="Replay model"
          value={model}
          onChange={(m) => {
            if (m === other) setOther(model);
            setModel(m);
          }}
        />
        <label>
          Compare with
          <select
            value={other === model ? "" : other}
            onChange={(e) => setOther(e.target.value)}
          >
            <option value="">No overlay</option>
            {models
              .filter((m) => m !== model)
              .map((m) => (
                <option key={m} value={m}>
                  {modelStyle(m).label}
                </option>
              ))}
          </select>
        </label>
        <label>
          Time ahead
          <select value={horizon} onChange={(e) => setHorizon(+e.target.value)}>
            {horizons.map((h) => (
              <option key={h} value={h}>
                +{h} min
              </option>
            ))}
          </select>
        </label>
        <label>
          Date · Eastern
          <input
            type="date"
            value={date2}
            min={dates2[0]}
            max={dates2.at(-1)}
            onChange={(e) => {
              if (e.target.value) loadDate(e.target.value);
            }}
          />
        </label>
      </div>
      <div className="rv-stats">
        <div>
          <small>Sensor · {clock2(t)}</small>
          <b>{row[1]} mg/dL</b>
        </div>
        <div>
          <small>Forecast · {clock2(target)}</small>
          <b className="rv-teal">{headline ?? "\u2014"}</b>
        </div>
        <div>
          <small>
            Observed {outcome != null ? "\xB7 " + clock2(actual[0]) : ""}
          </small>
          <b>{reveal ? (outcome ?? "Gap") : "Hidden"}</b>
        </div>
        <div>
          <small>Forecast error</small>
          <b className={error ? (error > 0 ? "rv-high" : "rv-low") : ""}>
            {error === null
              ? "\u2014"
              : error === 0
                ? "Exact"
                : Math.abs(error) + (error > 0 ? " too high" : " too low")}
          </b>
        </div>
      </div>
      <div className="rv-legend">
        <span>━ Sensor</span>
        <span className="rv-teal">━ {modelStyle(model).label}</span>
        {reference && (
          <span className="rv-alt">
            ┄ {modelStyle(other).label} · {reference.points.at(-1)?.v}
          </span>
        )}
        {reveal && <span>┄ Observed later</span>}
      </div>
      <svg
        ref={chart}
        className="rv-time"
        role="img"
        aria-label="Drag through historical glucose and forecasts"
        viewBox="0 0 900 365"
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, t };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const dt =
            ((((drag.current.x - e.clientX) * 900) /
              e.currentTarget.getBoundingClientRect().width) *
              span *
              minute) /
            812;
          change(nearest(rows, drag.current.t + dt));
        }}
      >
        <rect
          x={x2(t)}
          y="16"
          width={860 - x2(t)}
          height="330"
          fill="var(--teal)"
          opacity=".06"
        />
        {[0, 0.25, 0.5, 0.75, 1].map((q) => (
          <g key={q}>
            <line
              x1="48"
              x2="860"
              y1={y(max * q)}
              y2={y(max * q)}
              stroke="var(--ci-line)"
            />
            <text x="41" y={y(max * q) + 5} textAnchor="end">
              {Math.round(max * q)}
            </text>
          </g>
        ))}
        <line
          x1={x2(t)}
          x2={x2(t)}
          y1="18"
          y2="348"
          stroke="var(--ci-muted)"
          strokeDasharray="4 4"
        />
        <path
          d={trace(shown.filter((r) => r[0] <= t))}
          stroke="var(--ci-ink)"
          strokeWidth="3"
          fill="none"
        />
        <path
          d={trace(shown.filter((r) => r[0] >= t))}
          stroke="var(--ci-ink)"
          strokeWidth="2.5"
          strokeDasharray="3 4"
          fill="none"
        />
        {select(reference, "var(--alt)", true)}
        {select(path, "var(--teal)", false)}
        <circle cx={x2(t)} cy={y(row[1])} r="5" fill="var(--ci-ink)" />
        {outcome !== null && (
          <circle
            cx={x2(actual[0])}
            cy={y(outcome)}
            stroke="var(--ci-ink)"
            fill="var(--ci-panel)"
            strokeWidth="3"
            r="5"
          />
        )}
        {[-120, -60, 0, horizon].map((m) => (
          <text
            key={m}
            x={x2(t + m * minute)}
            y="281"
            textAnchor={
              m === -120 || m === horizon
                ? "start"
                : m === 0 && horizon <= 30
                  ? "end"
                  : "middle"
            }
          >
            {m ? sign(m) + "m" : "Start"}
          </text>
        ))}
        <text x="6" y="311">
          Carbs
        </text>
        <text x="6" y="341">
          Bolus
        </text>
        {[307, 337].map((v) => (
          <line
            key={v}
            x1="55"
            x2="860"
            y1={v}
            y2={v}
            stroke="var(--ci-line)"
          />
        ))}
        {treatments.map(([ts, k, v], i) => (
          <circle
            key={i}
            cx={x2(ts)}
            cy={k === "c" ? 307 : 337}
            r={Math.min(10, 3 + Math.sqrt(v) * (k === "c" ? 0.7 : 2))}
            fill={k === "c" ? "var(--high)" : "var(--low)"}
          >
            <title>{`${clock2(ts)} \xB7 ${v} ${k === "c" ? "g" : "U"}`}</title>
          </circle>
        ))}
      </svg>
      <div className="rv-row rv-transport">
        <button
          aria-label="Previous reading"
          disabled={idx === first && !di}
          onClick={() => step2(-1)}
        >
          ←
        </button>
        <input
          aria-label="Replay time"
          type="range"
          min={first}
          max={last}
          value={idx}
          aria-valuetext={clock2(t)}
          onChange={(e) => change(+e.target.value)}
        />
        <button
          aria-label="Next reading"
          disabled={idx === last && di === dates2.length - 1}
          onClick={() => step2(1)}
        >
          →
        </button>
        <button onClick={() => setReveal(!reveal)}>
          {reveal ? "Hide outcome" : "Reveal outcome"}
        </button>
      </div>
      <p>
        Drag the chart or scroll sideways to change the time. With a mouse, hold
        Shift while scrolling. Glucose is in mg/dL.
      </p>
      <div className="rv-picks">
        {models.map((m) => {
          const v = paths.find((p) => p.model === m)?.points.at(-1)?.v;
          return (
            <button
              key={m}
              disabled={v == null}
              aria-pressed={model === m}
              onClick={() => {
                if (m === other) setOther(model);
                setModel(m);
              }}
            >
              <small>{modelStyle(m).label}</small>
              <b>{v ?? "\u2014"}</b>
              {v != null && outcome != null && (
                <span>{sign(v - outcome)} error</span>
              )}
            </button>
          );
        })}
      </div>
      {!path && (
        <p>
          No complete forecast is available for this model at this time. Choose
          another model or time.
        </p>
      )}
      {sparse && <p>Basal history is incomplete at this time.</p>}
      <div className="rv-row">
        <strong>Events within 5 min of start</strong>
        {treatments
          .filter((e) => Math.abs(e[0] - t) <= 5 * minute)
          .map(([ts, k, v], i) => (
            <span key={i}>
              {clock2(ts)} · {v} {k === "c" ? "g" : "U"}
            </span>
          ))}
        {!treatments.some((e) => Math.abs(e[0] - t) <= 5 * minute) &&
          "None recorded"}
      </div>
      <details>
        <summary>
          Carbs and delivered boluses · {treatments.length} events
        </summary>
        {treatments.map(([ts, k, v], i) => (
          <p key={i}>
            {clock2(ts)} · {k === "c" ? v + " g entered" : v + " U completed"}
            {ts > t ? " \xB7 after forecast" : ""}
          </p>
        ))}
      </details>
    </>
  );
}

// demo/ui/review/analysis.tsx
import { useState as useState4 } from "react";
var label = (m) => modelStyle(m).label;
var percent = (n, d) => (d ? ((100 * n) / d).toFixed(1) + "%" : "\u2014");
var date = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
var direction = (v) =>
  Math.abs(v) < 0.05 ? "Centered" : sign(v) + (v > 0 ? " high" : " low");
function EventAccuracy({ event, matrix, bias, model, onModel, open, horizon }) {
  const windows =
    event === "night"
      ? [["night", "12\u20136 am"]]
      : [
          ...(event === "e" ? [["exercise", "During"]] : []),
          ...[0, 30, 60, 120].map((t, i) => [
            event + t,
            t + "\u2013" + [30, 60, 120, 180][i],
          ]),
        ];
  const rows = [...windows, ["all", "All times"]];
  const [[selected, minutes], select] = useState4([windows[0][0], horizon]);
  const group = matrix[minutes][selected];
  const anchor = {
    c: "pump carb entry",
    i: "bolus completion",
    e: "exercise ended",
  };
  const when = (key, name) =>
    key === "all"
      ? "at any time"
      : key === "night"
        ? "between midnight and 6 am ET"
        : key === "exercise"
          ? "during logged exercise"
          : name + " min after " + anchor[event];
  const description =
    "Forecasts made " +
    when(selected, rows.find(([key]) => key === selected)[1]) +
    ", predicting " +
    minutes +
    " min ahead";
  const metric = bias ? "bias" : "mae";
  const example = group?.models[model].example;
  return (
    <>
      <h2>
        {label(model)} · {bias ? "Average bias" : "Average absolute error"}{" "}
        (mg/dL)
      </h2>
      <p>
        {event === "night"
          ? "Rows show Eastern time at forecast start."
          : "Rows show when the forecast started after " +
            (event === "e" ? "exercise ended" : anchor[event]) +
            "."}{" "}
        Columns show how far ahead it predicted. Select a cell to compare
        models.
      </p>
      <div className="rv-columns">
        <div className="rv-map">
          <div className="rv-ahead">Minutes ahead →</div>
          <table
            aria-label={
              "Forecast " + metric + " in mg/dL by start time and horizon"
            }
          >
            <thead>
              <tr>
                <th scope="col">
                  {event === "night" ? "Start ET" : "Min since"}
                </th>
                {horizons.map((h) => (
                  <th key={h} scope="col">
                    +{h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([key, name]) => (
                <tr key={key}>
                  <th scope="row">{name}</th>
                  {horizons.map((h) => {
                    const cell = matrix[h][key],
                      s = cell?.models[model];
                    if (!s)
                      return (
                        <td key={h} aria-label="No matched forecasts">
                          —
                        </td>
                      );
                    const v = s[metric],
                      value = bias ? sign(v) : v.toFixed(1);
                    const ink = bias
                      ? v < 0
                        ? "var(--low)"
                        : "var(--high)"
                      : "var(--teal)";
                    const intensity = Math.min(
                      1,
                      Math.abs(v) / (bias ? 60 : 100),
                    );
                    const info =
                      when(key, name) +
                      ", " +
                      h +
                      " min ahead \xB7 " +
                      value +
                      " mg/dL \xB7 " +
                      count(cell.n) +
                      " forecasts";
                    return (
                      <td key={h}>
                        <button
                          aria-pressed={selected === key && minutes === h}
                          aria-label={info}
                          title={info}
                          style={{
                            backgroundColor:
                              "color-mix(in srgb," +
                              ink +
                              " " +
                              intensity * 36 +
                              "%,var(--ci-raised))",
                          }}
                          onClick={() => select([key, h])}
                        >
                          {value}
                          {cell.n < 30 && (
                            <small style={{ display: "block" }}>
                              n={cell.n}
                            </small>
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="rv-scale">
            <span>{bias ? "\u221260 or lower" : "0"}</span>
            <i className={bias ? "rv-diverging" : ""} />
            <span>{bias ? "+60 or higher" : "100 or higher"}</span>
          </div>
          <p>
            {bias
              ? "Negative values mean predictions ran low. Positive values mean they ran high. Errors can cancel out."
              : "Lower values mean smaller misses. Switch to Bias to see which way predictions missed."}
          </p>
          <small>
            — No match. Counts under 30 appear in cells. Windows include the
            start and exclude the end. Counts can vary across horizons. Each
            cell compares all models on identical targets. Forecasts can
            overlap.
          </small>
          <details>
            <summary>How event times work</summary>
            <p>
              Each entry or completed bolus portion resets its own clock. Carbs
              can include snacks or corrections. Exercise uses logged intervals
              and time since the latest end. All times includes every matched
              forecast in the period.
            </p>
          </details>
        </div>
        <aside className="rv-cell">
          <div aria-live="polite">
            <strong>{description}</strong>
            <p>
              {group
                ? count(group.n) + " matched forecasts per model"
                : "No matched forecasts in this cell."}
            </p>
          </div>
          {group && (
            <>
              <small>Absolute error · bias in mg/dL</small>
              {[...models]
                .sort((a, b) => group.models[a].mae - group.models[b].mae)
                .map((m) => {
                  const s = group.models[m];
                  return (
                    <button
                      className="rv-rank"
                      key={m}
                      onClick={() => onModel(m)}
                      aria-pressed={m === model}
                    >
                      <strong>{label(m)}</strong>
                      <span>
                        {s.mae.toFixed(1)} · {direction(s.bias)}
                      </span>
                    </button>
                  );
                })}
              {example != null && (
                <div className="rv-examples">
                  <button onClick={() => open(example, minutes)}>
                    Replay largest {label(model)} miss →
                  </button>
                  <small>
                    Forecast {date.format(example)} ET
                    <br />
                    Target {date.format(example + minutes * 6e4)} ET
                  </small>
                </div>
              )}
            </>
          )}
        </aside>
      </div>
    </>
  );
}
function LowAnalysis({ level, threshold, model, onModel, horizon, open }) {
  const s = level.models[model],
    n = s.hit + s.miss;
  const rate = (v) =>
    level.opportunities ? (1e3 * v) / level.opportunities : 0;
  const max = Math.max(
    50,
    ...models.map((m) => Math.ceil(rate(level.models[m].false) / 50) * 50),
  );
  return (
    <>
      <h2>Did {label(model)} see the low coming?</h2>
      <p>
        Simulated warnings within {horizon} minutes of a sustained low below{" "}
        {threshold} mg/dL. {count(n)} of {count(level.total)} episodes could be
        scored. {count(level.total - n)} lacked an eligible forecast or complete
        follow-up.
      </p>
      <div className="rv-stats">
        <div>
          <small>Episodes caught</small>
          <b className="rv-teal">{percent(s.hit, n)}</b>
          {count(s.hit)} caught · {count(s.miss)} missed
        </div>
        <div>
          <small>Median warning time</small>
          <b>{s.lead === null ? "\u2014" : s.lead + " min"}</b>
          {count(s.early)} caught ≥15 min early
        </div>
        <div>
          <small>False warnings</small>
          <b className="rv-high">{count(s.false)}</b>
          {level.opportunities
            ? ((1e3 * s.false) / level.opportunities).toFixed(1)
            : "\u2014"}{" "}
          per 1,000 eligible forecasts
        </div>
        <div>
          <small>Warnings followed by a low</small>
          <b>{percent(s.hit, s.hit + s.false)}</b>
          {count(s.hit)} of {count(s.hit + s.false)} warnings
        </div>
      </div>
      <h3>Detection and false warnings</h3>
      <p>
        Teal shows episodes caught from 0 to 100%. Orange shows false warnings
        from 0 to {max} per 1,000 eligible forecasts. Select a model to review
        its examples.
      </p>
      {models.map((m) => {
        const r = level.models[m];
        return (
          <button
            key={m}
            className="rv-trade"
            aria-pressed={m === model}
            onClick={() => onModel(m)}
          >
            <strong>{label(m)}</strong>
            <span>
              {percent(r.hit, n)} caught · {count(r.miss)} missed
              <span className="rv-track">
                <i style={{ width: (100 * r.hit) / (n || 1) + "%" }} />
              </span>
            </span>
            <span>
              {level.opportunities
                ? rate(r.false).toFixed(1) +
                  " per 1,000 \xB7 " +
                  count(r.false) +
                  " false"
                : "No eligible forecasts"}
              <span className="rv-track">
                <i
                  style={{
                    width: (100 * rate(r.false)) / max + "%",
                    background: "var(--high)",
                  }}
                />
              </span>
            </span>
            <span>{r.lead === null ? "\u2014" : r.lead + " min"} median</span>
          </button>
        );
      })}
      <h3>Replay recent examples · ET</h3>
      {s.examples.map((times, i) => (
        <div className="rv-row rv-examples" key={i}>
          <b>{["Caught", "Missed", "False warning"][i]}</b>
          {times.length ? (
            times.map((t) => (
              <button key={t} onClick={() => open(t)}>
                {date.format(t)} →
              </button>
            ))
          ) : (
            <small>None in this period</small>
          )}
        </div>
      ))}
      <details>
        <summary>How episodes and warnings are counted</summary>
        <p>
          Three consecutive five-minute sensor slots below {threshold} confirm a
          low starting at the first slot. Three at or above end it. Gaps split
          episodes. Lead time uses five-minute slots.
        </p>
        <p>
          All models share {count(level.opportunities)} eligible starts in this
          period. Starts require a reading at or above threshold, no active low,
          all five models and uninterrupted readings through the horizon plus
          two confirmation slots.
        </p>
        <p>
          An eligible issue starts at or above the threshold and has a known
          outcome at the horizon. Its endpoint below threshold counts as a
          warning. The first such warning within the horizon gets credit for the
          episode. Each warning with no onset in that window counts separately.
        </p>
        <p>
          Episodes need a complete window of eligible issue times in the
          selected period. These are historical simulations. Recorded treatments
          may change what happens after a forecast. No alerts were sent.
        </p>
      </details>
    </>
  );
}

// demo/ui/review/workspace.tsx
function Workspace({
  simulation,
  initial,
  dates: dates2,
  through,
  coverage,
  standalone,
  initialDay,
  initialTime,
  initialView,
}) {
  const [period, setPeriod] = useState5("recent"),
    [h, setH] = useState5(30),
    [direction2, setDirection] = useState5(0);
  const [profiles, setProfiles] = useState5(initial),
    [model, setModel] = useState5("ml");
  const [frame, setFrame] = useState5(initialDay),
    [t, setT] = useState5(initialTime);
  const [replayModel, pick] = useState5("ml"),
    [ahead, setAhead] = useState5(30);
  const [loading, setLoading] = useState5(false),
    [busy, setBusy] = useState5(false);
  const [message, setMessage] = useState5(""),
    [failed, setFailed] = useState5(false);
  const section = useRef3(null);
  const selected = coverage.filter(
    ([m]) => period === "recent" || m >= "2025-06-08",
  );
  const sum = (i) => count(selected.reduce((n, r) => n + r[i], 0));
  const [view, setView] = useState5(initialView);
  const [threshold, setThreshold] = useState5(70);
  const [event, setEvent] = useState5("c");
  const [bias, setBias] = useState5(false);
  const active = profiles.hourly[direction2];
  const shared = {
    model,
    onModel: setModel,
    horizon: h,
    open: (time2) => {
      if (!busy) void jump(time2, true);
    },
  };
  async function choose(p, horizon) {
    setLoading(true);
    setFailed(false);
    try {
      const result = simulation.profile(p, horizon);
      setProfiles(result);
      setPeriod(p);
      setH(horizon);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  async function jump(time2, example = false, minutes = h) {
    const d = localDate(time2);
    if (!dates2.includes(d)) {
      setMessage("No readings on this day. Select another date.");
      return;
    }
    setMessage("");
    setBusy(true);
    try {
      const next =
        time2 >= frame.start && time2 < frame.end ? frame : simulation.frame(d);
      const i = nearest(next.rows, time2);
      const target = next.rows[i]?.[0];
      if (target == null) {
        setMessage("No readings available.");
        return;
      }
      const actual =
        target < next.start
          ? next.rows.find((r) => r[0] >= next.start)
          : target >= next.end
            ? next.rows.findLast((r) => r[0] < next.end)
            : next.rows[i];
      if (!actual) return;
      setFrame(next);
      setT(actual[0]);
      if (example) {
        pick(model);
        setAhead(minutes);
        section.current?.scrollIntoView({ block: "start", behavior: "smooth" });
      }
    } catch {
      setMessage("Could not load this day. Try another date.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rv ci-stack">
      {!standalone && (
        <section className="ci-card">
          <small className="rv-kicker">
            Historical backtests · through {through}
          </small>
          <h1>How accurate were the forecasts?</h1>
          <div className="rv-row" role="group" aria-label="Analysis">
            {Object.entries({
              hourly: "By hour",
              events: "By event",
              lows: "Low warnings",
            }).map(([id, title]) => (
              <button
                key={id}
                aria-pressed={view === id}
                onClick={() => {
                  setView(id);
                }}
              >
                {title}
              </button>
            ))}
          </div>
          <div className="rv-row rv-controls">
            <label>
              Forecast period
              <select
                value={period}
                disabled={loading}
                onChange={(e) => choose(e.target.value, h)}
              >
                <option value="recent">Last 14 days</option>
                <option value="week">Last 7 days</option>
              </select>
            </label>
            <ModelSelect label="Model" value={model} onChange={setModel} />
            {view === "events" ? (
              <label>
                Heatmap metric
                <select
                  value={bias ? "bias" : "mae"}
                  onChange={(e) => setBias(e.target.value === "bias")}
                >
                  <option value="mae">Average absolute error</option>
                  <option value="bias">Bias · low or high</option>
                </select>
              </label>
            ) : (
              <label>
                Time ahead
                <select
                  value={h}
                  disabled={loading}
                  onChange={(e) => choose(period, +e.target.value)}
                >
                  {horizons.map((n) => (
                    <option value={n} key={n}>
                      +{n} min
                    </option>
                  ))}
                </select>
              </label>
            )}
            {view === "events" ? (
              <label>
                Event
                <select
                  value={event}
                  onChange={(e) => setEvent(e.target.value)}
                >
                  <option value="c">Carb entry</option>
                  <option value="i">Completed bolus</option>
                  <option value="night">Overnight</option>
                </select>
              </label>
            ) : view === "lows" ? (
              <label>
                Threshold
                <select
                  value={threshold}
                  onChange={(e) => setThreshold(+e.target.value)}
                >
                  <option value="70">Below 70 mg/dL</option>
                  <option value="54">Below 54 mg/dL</option>
                </select>
              </label>
            ) : (
              <label>
                Recent glucose change
                <select
                  value={direction2}
                  onChange={(e) => setDirection(+e.target.value)}
                >
                  {[
                    "All directions",
                    "Rising above 1 mg/dL/min",
                    "Falling faster than 1 mg/dL/min",
                    "Within \xB11 mg/dL/min",
                  ].map((name, i) => (
                    <option key={name} value={i}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {loading && <p role="status">Updating profile…</p>}
          {failed && (
            <p role="alert">
              Could not change the period. Previous results are still shown.
            </p>
          )}
          {view === "events" ? (
            <EventAccuracy
              key={event}
              event={event}
              matrix={profiles.matrix}
              bias={bias}
              model={model}
              onModel={setModel}
              horizon={h}
              open={(time2, minutes) => {
                if (!busy) void jump(time2, true, minutes);
              }}
            />
          ) : view === "lows" ? (
            <LowAnalysis
              level={profiles.levels[threshold]}
              threshold={threshold}
              {...shared}
            />
          ) : active ? (
            <ErrorProfile data={active} {...shared} />
          ) : (
            <p>No matched outcomes in this selection.</p>
          )}
          <details>
            <summary>Period coverage · {sum(3)} forecast times</summary>
            <p>
              Before filtering by direction or outcome, {sum(1)} sensor readings
              yielded {sum(2)} mean reversion estimates. {sum(4)} used
              incomplete basal history. Direction uses change over the preceding
              15 minutes. Forecast windows overlap. Matched targets must fall
              within the selected period.
            </p>
          </details>
        </section>
      )}
      <section className="ci-card" ref={section}>
        <small className="rv-kicker">
          Historical simulation · Eastern time · through {through}
        </small>
        <h1>Forecast review</h1>
        <p>
          What did each model predict from this reading? Change the replay model
          without moving time. Each curve uses only simulated readings available
          at the cursor.
        </p>
        {busy && <p role="status">Loading day…</p>}
        {message && <p role="alert">{message}</p>}
        <div inert={busy}>
          <Player
            frame={frame}
            cursor={t}
            model={replayModel}
            horizon={ahead}
            move={(time2) => {
              setMessage("");
              setT(time2);
            }}
            setModel={pick}
            setHorizon={setAhead}
            dates={dates2}
            loadDate={(d, edge) => {
              const start2 = zonedTime(d, 0),
                end2 = zonedTime(addDays(d, 1), 0);
              void jump(
                edge === "first"
                  ? start2
                  : edge === "last"
                    ? end2 - 1
                    : Math.min(end2 - 1, start2 + t - frame.start),
              );
            }}
          />
        </div>
      </section>
    </div>
  );
}

// demo/ui/timeline-view.tsx
import { useMemo, useState as useState6 } from "react";

// demo/ui/timeline-charts.tsx
import { useId as useId2 } from "react";
var timelineTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
var W = 1e3;
var H = 76;
var NS = "non-scaling-stroke";
var fraction = (t, [from, to]) => (t - from) / (to - from);
var inside = (t, [from, to]) => t >= from && t < to;
var x = (t, domain) => fraction(t, domain) * W;
var num = (v) => Number(v.toFixed(1)).toLocaleString("en-US");
var modelColor = (model) => `var(--ci-model-${modelStyle(model).color})`;
function tracePath(points, domain, y, stepped = false, step2 = TIMELINE_STEP) {
  return points
    .map((point, index) => {
      const prior = points[index - 1];
      const command =
        !prior || point.t - prior.t > step2 * 1.5 ? "M" : stepped ? "H" : "L";
      const location2 = x(point.t, domain).toFixed(1);
      return command === "H"
        ? `H${location2}V${y(point.v).toFixed(1)}`
        : `${command}${location2},${y(point.v).toFixed(1)}`;
    })
    .join("");
}
var rangeBands = [
  [0, 54, "urgent-low"],
  [54, 70, "low"],
  [70, 180, "in-range"],
  [180, 250, "high"],
  [250, 400, "urgent-high"],
];
function GlucoseRanges() {
  return (
    <div className="ci-tl-key" aria-label="Glucose ranges in mg/dL">
      {[
        "Below 54",
        "54 to <70",
        "70\u2013180",
        ">180\u2013250",
        "Above 250",
      ].map((label3, i) => (
        <span key={label3}>
          <i style={{ background: `var(--glucose-${rangeBands[i][2]})` }} />
          {label3}
        </span>
      ))}
    </div>
  );
}
function RangeBands({ y }) {
  return (
    <g aria-hidden="true">
      {rangeBands.map(([low, high, color2]) => (
        <rect
          key={color2}
          x="0"
          width={W}
          y={y(high)}
          height={Math.max(0, y(low) - y(high))}
          fill={`var(--glucose-${color2})`}
          opacity=".14"
        />
      ))}
    </g>
  );
}
function Rules({ domain, cursor }) {
  return (
    <>
      {[0.25, 0.5, 0.75].map((offset) => (
        <line
          key={offset}
          x1={offset * W}
          x2={offset * W}
          y2={H}
          stroke="var(--ci-line)"
          vectorEffect={NS}
        />
      ))}
      {inside(cursor, domain) && (
        <line
          x1={x(cursor, domain)}
          x2={x(cursor, domain)}
          y2={H}
          stroke="var(--ci-ink)"
          opacity=".66"
          vectorEffect={NS}
        />
      )}
    </>
  );
}
function eventTime(event, domain) {
  const bounds = event.currentTarget.getBoundingClientRect();
  return (
    domain[0] +
    ((event.clientX - bounds.left) / bounds.width) * (domain[1] - domain[0])
  );
}
function NavigatorChart({ points, domain, visible, select }) {
  const top2 = points.reduce((m, p) => Math.max(m, p.v), 300);
  const y = (v) => H - 3 - ((v - 35) / (top2 - 35)) * (H - 6);
  return (
    <>
      <small>Glucose overview · 35–{top2} mg/dL</small>
      <svg
        className="ci-tl-navigator"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="Glucose overview and visible range"
        onClick={(event) => select(eventTime(event, domain))}
      >
        <rect
          x={x(visible[0], domain)}
          width={x(visible[1], domain) - x(visible[0], domain)}
          height={H}
          fill="var(--glucose-in-range)"
          opacity=".18"
        />
        <path
          d={tracePath(
            points,
            domain,
            y,
            false,
            domain[1] - domain[0] >= 29 * 864e5 ? 864e5 : TIMELINE_STEP,
          )}
          stroke="var(--ci-ink)"
          strokeWidth="1"
          opacity=".78"
          fill="none"
          vectorEffect={NS}
        />
        {[visible[0], visible[1]].map((t) => (
          <line
            key={t}
            x1={x(t, domain)}
            x2={x(t, domain)}
            y2={H}
            stroke="var(--ci-ink)"
            vectorEffect={NS}
          />
        ))}
      </svg>
    </>
  );
}
var marks = /* @__PURE__ */ new Set(["heartRate", "restingHeartRate"]);
var bars = /* @__PURE__ */ new Set([
  "bolus",
  "carbs",
  "steps",
  "workout",
  "sleep",
  "activeEnergy",
]);
var fixedScale = {
  glucose: [40, 300],
  forecast: [40, 300],
  ciq: [40, 300],
  heartRate: [40, 160],
  basal: [0, 2],
  iob: [0, 5],
  bolus: [0, 2],
  carbs: [0, 25],
  steps: [0, 100],
  workout: [0, 5],
  sleep: [0, 5],
};
function LaneStack({
  ids,
  series,
  domain,
  cursor,
  select,
  horizon,
  reconstruction = false,
}) {
  const shared = [40, 300];
  for (const id of ids.filter((k) =>
    ["glucose", "forecast", "ciq"].includes(k),
  )) {
    for (const points of [series[id].points, series[id].secondary ?? []])
      for (const p of points) {
        if (inside(p.t, domain)) {
          shared[0] = Math.min(shared[0], p.v);
          shared[1] = Math.max(shared[1], p.v);
        }
      }
  }
  const uncollected = ids.filter((id) => series[id].collected === false);
  return (
    <section className="ci-tl-stack" aria-label="Synchronized timeline lanes">
      <div className="ci-tl-axis">
        <span>{timelineTime.format(domain[0])}</span>
        <span>{timelineTime.format(domain[1])}</span>
      </div>
      {ids
        .filter((id) => series[id].collected !== false)
        .map((id) => (
          <LaneRow
            shared={shared}
            key={id}
            id={id}
            lane={series[id]}
            domain={domain}
            cursor={cursor}
            select={select}
            horizon={horizon}
            reconstruction={reconstruction && id === "forecast"}
          />
        ))}
      {!!uncollected.length && (
        <p className="ci-tl-missing">
          <strong>Not yet collected</strong> ·{" "}
          {uncollected.map((id) => lanes[id].name).join(", ")}
        </p>
      )}
    </section>
  );
}
function LaneRow({
  shared,
  id,
  lane,
  domain,
  cursor,
  select,
  reconstruction,
  horizon,
}) {
  const hatch = useId2();
  const points = lane.points.filter((row) => inside(row.t, domain));
  const secondary =
    lane.secondary?.filter((row) => inside(row.t, domain)) ?? [];
  const times =
    lane.records?.filter((t) => inside(t, domain)) ?? points.map((p) => p.t);
  const { name, unit, cadence } = lanes[id];
  const title =
    id === "forecast"
      ? `${reconstruction ? "Computed baselines (reconstruction)" : name} \xB7 +${horizon} min`
      : name;
  const [lo, hi] = ["glucose", "forecast", "ciq"].includes(id)
    ? shared
    : (fixedScale[id] ?? [0, 1]);
  let min = lo;
  let max = hi;
  const groups = /* @__PURE__ */ new Map();
  for (const point of points) {
    min = Math.min(min, point.v);
    max = Math.max(max, point.v);
    const name2 = point.group ?? "";
    const group = groups.get(name2) ?? [];
    group.push(point);
    groups.set(name2, group);
  }
  for (const point of secondary) {
    min = Math.min(min, point.v);
    max = Math.max(max, point.v);
  }
  const bottom = H - 7;
  const y = (v) =>
    Math.max(0, Math.min(H, bottom - ((v - min) / (max - min)) * (H - 13)));
  const isBar = bars.has(id);
  const step2 = lane.daily ? 864e5 : TIMELINE_STEP;
  const asMarks = marks.has(id) && !reconstruction;
  const near = points.reduce(
    (best, point) =>
      Math.abs(cursor - point.t) <= step2 &&
      (!best || Math.abs(cursor - point.t) < Math.abs(cursor - best.t))
        ? point
        : best,
    null,
  );
  const slots = new Set(times.map((time2) => Math.floor(time2 / TIMELINE_STEP)))
    .size;
  const expected =
    Math.ceil(domain[1] / TIMELINE_STEP) -
    Math.floor(domain[0] / TIMELINE_STEP);
  const coverage =
    !lane.daily && (id === "glucose" || id === "basal")
      ? ` \xB7 ${slots}/${expected} bins`
      : "";
  const count2 = reconstruction
    ? `${points.length} persistence \xB7 ${secondary.length} trend`
    : `${times.length.toLocaleString("en-US")} ${times.length === 1 ? "record" : "records"}${coverage}`;
  const empty = times.length
    ? "No reference values in these cycles."
    : "No records in this window.";
  return (
    <article
      className={`ci-tl-lane${reconstruction ? " ci-tl-reconstructed" : ""}`}
    >
      <header>
        <h3>{title}</h3>
        <div>
          {num(min)}–{num(max)} {unit} ·{" "}
          {reconstruction
            ? "Computed baselines at target times"
            : lane.daily
              ? isBar
                ? "Daily total"
                : "Daily mean"
              : cadence}
        </div>
        <div>{count2}</div>
        {id === "forecast" &&
          !reconstruction &&
          [...groups.keys()].map((g) => (
            <span key={g}>
              <svg width="28" height="10" aria-hidden="true">
                <line
                  x1="0"
                  y1="5"
                  x2="28"
                  y2="5"
                  stroke={modelColor(g)}
                  strokeWidth="2"
                  strokeDasharray={modelStyle(g).dash}
                />
              </svg>{" "}
              {modelStyle(g).label}{" "}
            </span>
          ))}
        {near && (
          <output title={near.detail}>
            {num(near.v)} {unit}
            {near.group && id === "forecast"
              ? ` \xB7 ${modelStyle(near.group).label}`
              : ""}{" "}
            at {timelineTime.format(near.t)}
          </output>
        )}
      </header>
      <div className="ci-tl-plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`${title}. ${points.length ? count2 : empty}`}
          onClick={
            select ? (event) => select(eventTime(event, domain)) : void 0
          }
        >
          {reconstruction && (
            <>
              <defs>
                <pattern
                  id={hatch}
                  width="12"
                  height="12"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(25)"
                >
                  <line
                    y2="12"
                    stroke="var(--ci-muted)"
                    strokeWidth="2"
                    opacity=".35"
                  />
                </pattern>
              </defs>
              <rect width={W} height={H} fill={`url(#${hatch})`} />
            </>
          )}
          {(id === "glucose" || id === "forecast" || id === "ciq") && (
            <RangeBands y={y} />
          )}
          <Rules domain={domain} cursor={cursor} />
          {id === "forecast" && !reconstruction ? (
            [...groups].map(([group, rows]) => {
              const last = rows.at(-1);
              return (
                <g key={group}>
                  <path
                    d={tracePath(rows, domain, y, false, step2)}
                    stroke={modelColor(group)}
                    strokeDasharray={modelStyle(group).dash}
                    strokeWidth="2"
                    fill="none"
                    vectorEffect={NS}
                  />
                  <ellipse
                    cx={x(last.t, domain)}
                    cy={y(last.v)}
                    rx="3.5"
                    ry="2"
                    fill={modelColor(group)}
                  />
                </g>
              );
            })
          ) : isBar || asMarks ? (
            [...groups].map(([group, rows]) => (
              <path
                key={group}
                aria-label={group || title}
                d={rows
                  .map(
                    (p) =>
                      `M${x(p.t, domain).toFixed(1)},${(isBar ? bottom : y(p.v) - 1).toFixed(1)}V${(isBar ? y(p.v) : y(p.v) + 1).toFixed(1)}`,
                  )
                  .join("")}
                stroke={
                  id === "forecast"
                    ? modelColor(group)
                    : group === "automatic correction"
                      ? "var(--ci-muted)"
                      : "var(--ci-ink)"
                }
                strokeWidth={id === "forecast" ? "1.6" : "2"}
                fill="none"
                vectorEffect={NS}
              />
            ))
          ) : (
            <>
              <path
                d={tracePath(
                  points,
                  domain,
                  y,
                  id === "basal" && !lane.daily,
                  step2,
                )}
                stroke="var(--ci-ink)"
                strokeWidth="1.4"
                fill="none"
                strokeDasharray={
                  id === "ciq" ? "1 4" : reconstruction ? "6 4" : void 0
                }
                vectorEffect={NS}
              />
              {points.length > 0 && (
                <path
                  d={points
                    .filter(
                      (p, i) =>
                        (!points[i - 1] ||
                          p.t - points[i - 1].t > 1.5 * step2) &&
                        (!points[i + 1] || points[i + 1].t - p.t > 1.5 * step2),
                    )
                    .map((p) => `M${x(p.t, domain)},${y(p.v) - 1}v2`)
                    .join("")}
                  fill="none"
                  stroke="var(--ci-ink)"
                  strokeWidth="2"
                  vectorEffect={NS}
                />
              )}
              <path
                d={tracePath(
                  secondary,
                  domain,
                  y,
                  id === "basal" && !lane.daily,
                  step2,
                )}
                stroke={reconstruction ? "var(--ci-muted)" : "var(--ci-muted)"}
                strokeWidth="1.5"
                strokeDasharray={reconstruction ? "3 3" : "5 4"}
                fill="none"
                vectorEffect={NS}
              />
            </>
          )}
        </svg>
        {!points.length && <span className="ci-tl-empty">{empty}</span>}
        {id === "forecast" && !reconstruction && points.length > 0 && (
          <div className="ci-tl-key">
            {[...groups.keys()].map((group) => (
              <span key={group}>
                <i style={{ background: modelColor(group) }} />
                {modelStyle(group).label} · simulated
              </span>
            ))}
          </div>
        )}
        {id === "basal" && points.length > 0 && (
          <div className="ci-tl-key">
            <span>Delivery estimate · solid</span>
            <span>Profile · dashed</span>
          </div>
        )}
        {id === "bolus" && points.length > 0 && (
          <div className="ci-tl-key">
            <span>Manual · neutral</span>
            <span>
              <i style={{ background: "var(--ci-muted)" }} />
              Automatic correction
            </span>
          </div>
        )}
        {id === "ciq" && points.length > 0 && (
          <div className="ci-tl-key">
            <span>Dotted · pump +30 min reference, unverified</span>
          </div>
        )}
        {reconstruction && (
          <div className="ci-tl-key">
            <span>Persistence · neutral dashes</span>
            <span>
              <i style={{ background: "var(--ci-muted)" }} />
              Damped trend
            </span>
          </div>
        )}
      </div>
    </article>
  );
}

// demo/ui/timeline-view.tsx
var recordDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  dateStyle: "medium",
});
var spans = [
  [1, "1 h"],
  [3, "3 h"],
  [6, "6 h"],
  [10, "10 h"],
  [12, "12 h"],
  [18, "18 h"],
  [24, "24 h"],
  [72, "3 days"],
  [168, "7 days"],
  [336, "14 days"],
  [720, "30 days"],
  [2160, "90 days"],
];
function TimelineView({ data, handle, horizon, initialCursor, children }) {
  const { from, to } = data;
  const [preset, setPreset] = useState6("daily");
  const [ids, setIds] = useState6(presets.daily.lanes);
  const [span, setSpan] = useState6(
    data.daily ? 30 * 24 * HOUR2 : presets.daily.span,
  );
  const [center, setCenter] = useState6(initialCursor ?? to);
  const [cursor, setCursor] = useState6(initialCursor ?? to - TIMELINE_STEP);
  const [align, setAlign] = useState6("off");
  const [reconstruction, setReconstruction] = useState6(false);
  const domain = visibleWindow(from, to, center, span);
  const clamp2 = (time2, a = from, b = to) => Math.max(a, Math.min(b, time2));
  const seek = (time2) => {
    const bounded = Math.round(clamp2(time2));
    setCenter(bounded);
    setCursor(bounded);
  };
  const selectPreset = (name) => {
    setPreset(name);
    setIds(presets[name].lanes);
    setSpan(data.daily ? 30 * 24 * HOUR2 : presets[name].span);
    setCenter(cursor);
  };
  const renderedIds = ids.filter(
    (id) => id !== "sleep" || data.lanes.sleep.collected,
  );
  const series = reconstruction
    ? { ...data.lanes, forecast: data.reconstruction }
    : data.lanes;
  const sliderCursor = clamp2(cursor, ...domain);
  return (
    <div className="ci-stack">
      <section className="ci-card ci-tl-intro">
        <div>
          <h1>Timeline</h1>
          <p>
            Glucose, forecasts, pump delivery and HealthKit on a shared time
            axis.
          </p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            location.hash =
              "intelligence/replay?at=" + Math.round(sliderCursor);
          }}
        >
          <input type="hidden" name="ctx" value={handle} />
          <input type="hidden" name="cursor" value={Math.round(sliderCursor)} />
          <button className="ci-button">Open cursor in Replay</button>
        </form>
      </section>
      {data.daily && (
        <p className="ci-message">
          This range shows daily summaries of historical records. Select fewer
          than 30 days for five-minute detail, event alignment and computed
          baselines.
        </p>
      )}
      {children && <section className="ci-card">{children}</section>}
      <section
        className="ci-card ci-tl-controls"
        aria-label="Timeline controls"
      >
        <div className="ci-tl-options">
          <label>
            Lane preset{" "}
            <select
              value={preset}
              onChange={(e) => selectPreset(e.target.value)}
            >
              {Object.entries(presets).map(([name, value]) => (
                <option key={name} value={name}>
                  {value.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Align glucose by{" "}
            <select
              value={align}
              disabled={data.daily}
              onChange={(e) => setAlign(e.target.value)}
            >
              <option value="off">Clock time</option>
              <option value="low">Low onset</option>
              <option value="meal">Meal entry</option>
            </select>
          </label>
          <label>
            Forecast provenance{" "}
            <select
              value={reconstruction ? "reconstructed" : "recorded"}
              disabled={data.daily}
              onChange={(e) =>
                setReconstruction(e.target.value === "reconstructed")
              }
            >
              <option value="recorded">Simulated ensemble</option>
              <option value="reconstructed">Reconstructed, not recorded</option>
            </select>
          </label>
          <details className="ci-tl-picker">
            <summary className="ci-button">Choose lanes</summary>
            <div>
              {laneIds.map((id) => (
                <label key={id}>
                  <input
                    type="checkbox"
                    checked={ids.includes(id)}
                    disabled={id === "sleep" && !data.lanes.sleep.collected}
                    onChange={() =>
                      setIds(
                        laneIds.filter((candidate) =>
                          candidate === id
                            ? !ids.includes(candidate)
                            : ids.includes(candidate),
                        ),
                      )
                    }
                  />
                  {lanes[id].name}
                  {activityIds.some((kind) => kind === id) &&
                  !data.lanes[id].collected
                    ? " \xB7 Not yet collected"
                    : ""}
                </label>
              ))}
            </div>
          </details>
        </div>
        {reconstruction && (
          <p className="ci-tl-mode">
            <strong>Reconstructed, not recorded.</strong> Computed persistence
            and damped trend use glucose that was available by each historical
            issue time.
          </p>
        )}
      </section>
      {align === "off" ? (
        <>
          <section
            className="ci-card ci-tl-record"
            aria-label="Record navigator"
          >
            <div className="ci-tl-intro">
              <div>
                <h2>Record navigator</h2>
                <p>
                  {recordDate.format(from)} to {recordDate.format(to)}
                </p>
              </div>
              <div className="ci-tl-options">
                <button
                  className="ci-button"
                  type="button"
                  disabled={domain[0] <= from}
                  onClick={() => seek((domain[0] + domain[1]) / 2 - span)}
                >
                  Earlier
                </button>
                <label>
                  Visible range{" "}
                  <select
                    value={span / HOUR2}
                    onChange={(e) => {
                      setSpan(Number(e.target.value) * HOUR2);
                      setCenter(cursor);
                    }}
                  >
                    {spans
                      .filter(([hours]) => hours <= 336)
                      .map(([hours, label3]) => (
                        <option key={hours} value={hours}>
                          {label3}
                        </option>
                      ))}
                  </select>
                </label>
                <button
                  className="ci-button"
                  type="button"
                  disabled={domain[1] >= to}
                  onClick={() => seek((domain[0] + domain[1]) / 2 + span)}
                >
                  Later
                </button>
              </div>
            </div>
            <NavigatorChart
              points={data.lanes.glucose.points}
              domain={[from, to]}
              visible={domain}
              select={seek}
            />
            <input
              type="range"
              min={from}
              max={to}
              step="any"
              value={clamp2(center)}
              onChange={(e) => seek(e.target.valueAsNumber)}
              aria-label="Navigate the selected record"
              aria-valuetext={timelineTime.format(clamp2(center))}
            />
          </section>
          <section className="ci-card ci-tl-lanes">
            <div className="ci-tl-intro">
              <div>
                <h2>Synchronized lanes</h2>
                <GlucoseRanges />
              </div>
              <label className="ci-tl-cursor">
                Cursor · {timelineTime.format(sliderCursor)} ET
                <input
                  type="range"
                  min={Math.floor(domain[0])}
                  max={Math.floor(domain[1])}
                  step={6e4}
                  value={Math.floor(sliderCursor)}
                  onChange={(e) => setCursor(e.target.valueAsNumber)}
                  aria-label="Timeline cursor"
                  aria-valuetext={timelineTime.format(sliderCursor)}
                />
              </label>
            </div>
            {renderedIds.length ? (
              <LaneStack
                ids={renderedIds}
                series={series}
                domain={domain}
                cursor={sliderCursor}
                select={(value) => setCursor(clamp2(value, ...domain))}
                horizon={horizon}
                reconstruction={reconstruction}
              />
            ) : (
              <p>Choose lanes to display.</p>
            )}
          </section>
        </>
      ) : (
        <AlignedView
          key={align}
          data={data}
          anchor={align}
          open={(t) => {
            seek(t);
            setAlign("off");
          }}
        />
      )}
    </div>
  );
}
function AlignedView({ data, anchor, open }) {
  const anchors = anchor === "low" ? data.lows : data.meals;
  const { offsets, traces, stats } = useMemo(
    () => alignGlucose(data.lanes.glucose.points, anchors),
    [data, anchors],
  );
  const [offset, setOffset] = useState6(0);
  const [selected, setSelected] = useState6(null);
  const row = stats.find((item) => item.t === offset);
  const points = (values) =>
    values.flatMap((value, i) =>
      value == null ? [] : [{ t: offsets[i] * 6e4, v: value }],
    );
  const domain = [-ALIGN_BEFORE * 6e4, ALIGN_AFTER * 6e4];
  const top2 = traces.reduce(
    (m, t) => Math.max(m, ...t.values.map((v) => v ?? 0)),
    350,
  );
  const y = (v) =>
    Math.max(0, Math.min(76, 74 - ((v - 35) * 72) / (top2 - 35)));
  const at2 = (min) => fraction(min * 6e4, domain) * 1e3;
  const name = anchor === "low" ? "low onset" : "meal entry";
  return (
    <section className="ci-card ci-tl-align">
      <h2>Glucose aligned at {name}</h2>
      <p>
        {anchors.length}{" "}
        {anchor === "low" ? "low episodes below 70 mg/dL" : "meal entries"} in
        the selected record. Scale 35–{top2} mg/dL. Each trace spans one hour
        before to three hours after the event.
      </p>
      {anchor === "meal" && (
        <p>
          Meal times come from carbohydrate entries. Pump calculator times can
          differ from when eating began.
        </p>
      )}
      {!anchors.length ? (
        <p>No matching events were recorded.</p>
      ) : (
        <>
          <svg
            viewBox="0 0 1000 76"
            preserveAspectRatio="none"
            className="ci-tl-aligned-plot"
            role="img"
            aria-label={`Individual glucose traces and median around ${name}`}
          >
            <RangeBands y={y} />
            <line
              x1={at2(0)}
              x2={at2(0)}
              y2="76"
              stroke="var(--ci-ink)"
              strokeDasharray="3 4"
              vectorEffect="non-scaling-stroke"
            />
            {traces.map((trace) => (
              <path
                key={trace.t}
                d={tracePath(points(trace.values), domain, y)}
                stroke={
                  selected === trace.t ? "var(--ci-ink)" : "var(--ci-muted)"
                }
                opacity={selected === trace.t ? 1 : 0.23}
                fill="none"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path
              d={tracePath(points(stats.map((item) => item.v)), domain, y)}
              stroke="var(--ci-ink)"
              strokeWidth="2"
              fill="none"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={at2(offset)}
              x2={at2(offset)}
              y2="76"
              stroke="var(--ci-ink)"
              opacity=".54"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div className="ci-tl-align-axis">
            <span>−60 min</span>
            <strong>0 · {name}</strong>
            <span>+180 min</span>
          </div>
          <div className="ci-tl-options">
            <label>
              Offset · {offset > 0 ? "+" : ""}
              {offset} min
              <input
                type="range"
                min={-ALIGN_BEFORE}
                max={ALIGN_AFTER}
                step="5"
                value={offset}
                onChange={(e) => setOffset(e.target.valueAsNumber)}
                aria-label="Aligned offset"
              />
            </label>
            <output>
              {row?.count ?? 0}/{anchors.length} contributors
              {row?.v == null ? "" : ` \xB7 Median ${row.v} mg/dL`}
            </output>
          </div>
          <div className="ci-tl-options">
            <label>
              Highlight an event{" "}
              <select
                value={selected ?? ""}
                onChange={(e) =>
                  setSelected(e.target.value ? Number(e.target.value) : null)
                }
              >
                <option value="">All events</option>
                {anchors.map((t) => (
                  <option key={t} value={t}>
                    {timelineTime.format(t)}
                  </option>
                ))}
              </select>
            </label>
            {selected != null && (
              <button
                type="button"
                className="ci-button"
                onClick={() => open(selected)}
              >
                View event in lanes
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

// demo/intelligence.tsx
var top = [
  ["dashboard", "Dashboard"],
  ["day", "Trends"],
  ["analysis", "Analysis"],
  ["insights", "AI Insights"],
  ["intelligence/today", "Intelligence"],
  ["meals", "Meals"],
];
var sections = [
  ["today", "Today"],
  ["models/history", "Models"],
  ["replay/review", "Replay"],
  ["patterns", "Patterns"],
];
var tabs = {
  today: [
    ["today", "Today"],
    ["today/live", "Live"],
  ],
  models: [
    ["models", "Recorded forecasts"],
    ["models/history", "Historical backtests"],
    ["models/lab", "Lab"],
  ],
  replay: [
    ["replay/review", "Forecast review"],
    ["replay/episodes", "Episodes"],
    ["replay", "Replay at issue time"],
  ],
  patterns: [
    ["patterns", "Findings"],
    ["patterns/timeline", "Timeline"],
    ["patterns/overview", "14-day grid"],
  ],
};
var url = (path) => "#intelligence/" + path;
var link = (path, t) => url(path + "?at=" + t);
var color = (m) => "var(--ci-model-" + modelStyle(m).color + ")";
var label2 = (m) => modelStyle(m).label;
var pct = (n) => Math.round(100 * n) + "%";
function Shell({ route, reset, children }) {
  const section = route.split("/")[0];
  const inside2 = !!tabs[section] || route === "data";
  return (
    <div className="ci-layout">
      <header className="apphead">
        <div>
          <div className="topline">
            <a href="#dashboard">ClearSugar</a>
            <span>Synthetic demo</span>
            <a href="#bolus">Bolus screens</a>
            <button onClick={reset}>↻ New data</button>
          </div>
          <nav aria-label="ClearSugar">
            {top.map(([path, title]) => (
              <a
                key={path}
                href={"#" + path}
                aria-current={
                  (
                    inside2
                      ? path === "intelligence/today"
                      : route === path || (route === "trends" && path === "day")
                  )
                    ? "page"
                    : void 0
                }
              >
                {title}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <div className={inside2 || route === "bolus" ? "ci" : "website"}>
        {inside2 && (
          <div className="ci-frame">
            <div className="ci-top">
              <nav aria-label="Intelligence">
                {sections.map(([path, title]) => (
                  <a
                    key={path}
                    href={url(path)}
                    aria-current={
                      path.split("/")[0] === section ? "page" : void 0
                    }
                  >
                    {title}
                  </a>
                ))}
              </nav>
              <a
                className="ci-chip"
                aria-current={route === "data" ? "page" : void 0}
                href={url("data")}
              >
                Data · 14 days
              </a>
            </div>
            <div className="ci-record">
              Simulated forecasts from Jun 1 through Jun 14, 2025 · Eastern time
              · Illustrative models only
            </div>
          </div>
        )}
        <main
          className={
            inside2 || route === "bolus" ? "ci-content" : "web-content"
          }
        >
          {inside2 && tabs[section] && (
            <nav className="ci-tabs" aria-label={section + " views"}>
              {tabs[section].map(([path, title]) => (
                <a
                  key={path}
                  href={url(path)}
                  aria-current={path === route ? "page" : void 0}
                >
                  {title}
                </a>
              ))}
            </nav>
          )}
          {inside2 && !["models/history", "replay/review"].includes(route) && (
            <nav className="ci-context">
              <a href={url("data")}>Jun 1, 2025 to Jun 14, 2025</a>
              <a href={url("replay")}>Simulated forecasts · +30 min</a>
            </nav>
          )}
          {children}
          <footer>
            ClearSugar 2 Community · Fictional data · No device connection or
            dosing guidance ·{" "}
            <a href="#bolus">Bolus and personalization screenshots</a>
          </footer>
        </main>
      </div>
    </div>
  );
}
function Facts({ rows }) {
  return (
    <dl>
      {rows.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
function Table({ columns, rows }) {
  return (
    <div className="ci-table">
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => (
                <td key={j}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Stats({ rows }) {
  return (
    <div className="ci-facts">
      {rows.map(([k, v]) => (
        <div key={k}>
          <span>{k}</span>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  );
}
function DayPlot({ s, date: date2 }) {
  const [h, setH] = useState7(30),
    [model, pick] = useState7("ensemble"),
    [table, toggle] = useState7(false),
    [baseline, add] = useState7(false);
  const from = zonedTime(date2, 0),
    to = from + day - step;
  const readings = s.glucose.slice(at(from), at(to) + 1);
  const pairs = readings
    .filter((r) => at(r.t) >= h / 5)
    .map(({ t, v }) => ({ t, v, forecast: s.estimates(h)[at(t) - h / 5] }));
  const meals = s.meals.filter(([t]) => t >= from && t <= to);
  const errors = pairs
    .filter((p) => Math.abs(p.forecast[model] - p.v) > 30)
    .map((p) => ({ t: p.t, forecast: p.forecast[model], observed: p.v }));
  return (
    <section className="ci-card">
      <div className="td-head">
        <h2>
          {date2 === dates.at(-1) ? "Last 24 hours" : date2}
          <small>
            Sensor glucose and simulated forecasts at their target times · mg/dL
          </small>
        </h2>
        <div className="td-tools">
          <button className="ci-button" onClick={() => toggle(!table)}>
            View as {table ? "chart" : "table"}
          </button>
          <nav className="td-seg">
            {[15, 30, 60].map((n) => (
              <button
                key={n}
                className="ci-button"
                aria-pressed={h === n}
                onClick={() => setH(n)}
              >
                +{n} min
              </button>
            ))}
          </nav>
        </div>
      </div>
      <div className="td-tools demo-controls">
        <ModelSelect label="Model " value={model} onChange={pick} />
        <label>
          <input
            type="checkbox"
            checked={baseline}
            onChange={() => add(!baseline)}
          />{" "}
          Computed baselines
        </label>
        <a href={"#day?date=" + date2}>Full day chart →</a>
      </div>
      {table ? (
        <Table
          columns={["Target ET", "Glucose", "Forecast", "Error", "Replay"]}
          rows={pairs
            .slice()
            .reverse()
            .map((p) => [
              time(p.t),
              p.v,
              p.forecast[model],
              p.forecast[model] - p.v,
              <a href={link("replay", p.t - (step * h) / 5)}>Issue time</a>,
            ])}
        />
      ) : (
        <>
          <GlucoseChart
            from={from}
            to={to}
            readings={readings}
            label="Sensor glucose and forecasts in mg/dL"
            errors={errors}
            episodes={meals.map(([t, , c]) => ({
              t,
              v: s.glucose[at(t)].v,
              href: link("replay", t),
              label: "Replay " + c + " g at " + time(t),
            }))}
            lines={(baseline
              ? [.../* @__PURE__ */ new Set([model, "trend", "persistence"])]
              : [model]
            ).map((m) => ({
              key: m,
              color: color(m),
              dash: m === model ? void 0 : modelStyle(m).dash,
              points: pairs.map((p) => ({ t: p.t, v: p.forecast[m] })),
            }))}
            readout={(t) => (
              <>
                <b>{time(t)}</b>
                <span>Sensor {s.glucose[at(t)].v} mg/dL</span>
                <span>
                  {label2(model)}{" "}
                  {s.estimates(h)[at(t) - h / 5]?.[model] ?? "\u2014"}
                </span>
              </>
            )}
          />
          <p className="td-legend">
            <span>
              <i className="td-sw td-sw-ink" />
              Sensor glucose
            </span>
            <span>
              <i className="td-sw" style={{ borderColor: color(model) }} />
              {label2(model)} +{h} min
            </span>
            ◇ Replay a meal
          </p>
        </>
      )}
      <div className="td-tools">
        {meals.map(([t, , g]) => (
          <a className="ci-button" key={t} href={link("replay", t)}>
            {time(t)} · {g} g
          </a>
        ))}
      </div>
    </section>
  );
}
function Today({ s }) {
  const n = s.glucose.filter((r) => r.v >= 70 && r.v <= 180).length;
  const e = s.errors(30);
  const low = s.lows.filter((l) => l.threshold === 70);
  return (
    <div className="ci-stack td">
      <section className="ci-card td-facts">
        <h1>
          The last 14 days <span className="td-tag">Descriptive</span>
        </h1>
        <Facts
          rows={[
            [
              "Window",
              "Jun 1, 2025 to Jun 14, 2025 \xB7 Today and the previous 13 days",
            ],
            [
              "Model and horizon",
              "Ensemble, 30 minutes ahead, compared with persistence and a damped trend",
            ],
            [
              "Since recording began",
              s.rows.length.toLocaleString() +
                " simulated forecast issues since Jun 1, 12:00 AM ET",
            ],
            [
              "Scheduled evidence through today",
              e.length.toLocaleString() + " paired forecasts across 14 days",
            ],
            [
              "Low episodes",
              low.length +
                " episodes below 70 mg/dL, including " +
                s.lows.filter((l) => l.threshold === 54).length +
                " intervals below 54 mg/dL",
            ],
          ]}
        />
        <p>
          All models here are simulations. Forecast windows overlap. The
          comparisons describe this fictional fortnight and cannot establish
          clinical performance.
        </p>
      </section>
      <DayPlot s={s} date={dates.at(-1)} />
      <h2>14-day summary</h2>
      <div className="td-figures">
        {[
          [
            "Time in range \xB7 70\u2013180",
            pct(n / s.rows.length),
            "patterns/timeline",
          ],
          [
            "+30 minute mean absolute error",
            mean(e.map((p) => Math.abs(p.errors.ensemble))).toFixed(1) +
              " mg/dL",
            "models/history",
          ],
          ["Low episodes", low.length, "replay/episodes"],
        ].map(([k, v, path]) => (
          <a className="ci-card td-fig" key={k} href={url(String(path))}>
            <h2>{k}</h2>
            <div className="td-fig-row">
              <strong>{v}</strong>
            </div>
          </a>
        ))}
      </div>
      <section className="ci-card">
        <h2>Worth reviewing</h2>
        <ul className="td-worth">
          <li>
            <a href={url("patterns")}>Review findings across meal periods →</a>
          </li>
          <li>
            <a href={url("models/history")}>
              Explore errors by hour, event and low warning →
            </a>
          </li>
        </ul>
      </section>
      <section className="ci-card">
        <h2>Live forecast and pump state</h2>
        <p>Play back simulated readings and pump records.</p>
        <a className="ci-button" href={url("today/live")}>
          Open the Live page
        </a>
      </section>
    </div>
  );
}
function Review({ s, route, query, date: date2 }) {
  const initial = useMemo2(() => s.profile("recent", 30), [s]);
  const t = s.rows[at(Number(query.get("at")) || zonedTime(date2, 12, 30))][0];
  return (
    <Workspace
      simulation={s}
      initial={initial}
      initialDay={s.frame(localDate(t))}
      initialTime={t}
      standalone={route === "replay/review"}
      initialView="hourly"
      dates={dates}
      through="Jun 14, 2025"
      coverage={dates.map((d, i) => [d, 288, 288, 288, 0, 0])}
    />
  );
}
function Live({ s, date: date2 }) {
  const [tick, seek] = useState7(at(zonedTime(date2, 14))),
    [playing, play] = useState7(false);
  useEffect3(() => {
    if (!playing) return;
    const timer = setInterval(
      () => seek((n) => (n >= 4031 ? 288 : n + 1)),
      900,
    );
    return () => clearInterval(timer);
  }, [playing]);
  const t = s.rows[tick][0],
    from = t - 72 * step;
  const lines = historyPaths(s.rows[tick], 60).paths.map((p) => ({
    key: p.model,
    color: color(p.model),
    dash: modelStyle(p.model).dash,
    points: [s.glucose[tick], ...p.points.map((q) => ({ t: q.t, v: q.v }))],
  }));
  const last = s.events.filter((r) => r[0] <= t).reverse();
  return (
    <div className="ci-stack td">
      <section className="ci-card td-facts">
        <h1>Forecast and pump state</h1>
        <Facts
          rows={[
            ["Simulation time", time(t) + " ET"],
            ["Sensor glucose", s.rows[tick][1] + " mg/dL"],
            [
              "Last bolus",
              last.find((e) => e[1] === "i")?.[2]
                ? last.find((e) => e[1] === "i")[2] + " U"
                : "\u2014",
            ],
            [
              "Last carb entry",
              last.find((e) => e[1] === "c")?.[2]
                ? last.find((e) => e[1] === "c")[2] + " g"
                : "\u2014",
            ],
          ]}
        />
        <div className="demo-controls">
          <button className="ci-button" onClick={() => play(!playing)}>
            {playing ? "Pause" : "Play readings"}
          </button>
          <input
            type="range"
            aria-label="Playback time"
            min={72}
            max={4031}
            value={tick}
            onChange={(e) => seek(+e.target.value)}
          />
          <a href={link("patterns/timeline", t)}>View synchronized lanes →</a>
        </div>
      </section>
      <section className="ci-card">
        <h2>Recent glucose and forecasts · mg/dL</h2>
        <GlucoseChart
          label="Last six hours with projections"
          from={from}
          to={t + 12 * step}
          now={t}
          readings={s.glucose.slice(Math.max(0, tick - 72), tick + 1)}
          lines={lines}
        />
        <Table
          columns={["Simulated model", "+15 min", "+30 min", "+60 min"]}
          rows={models.map((m) => [
            <span style={{ color: color(m) }}>{label2(m)}</span>,
            ...[15, 30, 60].map((h) => s.estimates(h)[tick][m]),
          ])}
        />
      </section>
      <section className="ci-card">
        <h2>Recent pump activity</h2>
        <Table
          columns={["Time ET", "Event", "Amount"]}
          rows={last
            .slice(0, 8)
            .map(([t2, k, v]) => [
              time(t2),
              k === "i" ? "Bolus" : "Carb entry",
              v + (k === "i" ? " U" : " g"),
            ])}
        />
      </section>
    </div>
  );
}
function Compare({ s }) {
  const [h, pick] = useState7(30),
    [mode, set] = useState7("Grouped by result"),
    [cohort, filter] = useState7("All times");
  const group = (n) =>
    s
      .errors(n)
      .filter(
        (r) =>
          cohort === "All times" ||
          (cohort === "Overnight" ? r.i % 288 < 72 : r.i % 288 >= 72),
      );
  const matches = group(h);
  const scores = models
    .map((m) => ({ m, ...s.summary(matches, m) }))
    .sort((a, b) => a.mae - b.mae);
  return (
    <div className="ci-stack">
      <section className="ci-card">
        <h1>Recorded forecasts</h1>
        <p>
          Simulated five-minute issues with matched targets. Errors are forecast
          minus sensor, in mg/dL. Overlapping forecasts share readings.
        </p>
        <div className="demo-controls">
          {["All times", "Daytime", "Overnight"].map((k) => (
            <button
              className="ci-button"
              aria-pressed={k === cohort}
              key={k}
              onClick={() => filter(k)}
            >
              {k}
            </button>
          ))}
        </div>
        <Stats
          rows={[
            ["Matched targets", matches.length.toLocaleString()],
            ["Models", models.length],
            ["Period", "14 days"],
          ]}
        />
      </section>
      <section className="ci-card">
        <h2>Scheduled forecasts</h2>
        <div className="demo-controls">
          {["Grouped by result", "Leaderboard and fans", "By horizon"].map(
            (k) => (
              <button
                className="ci-button"
                key={k}
                aria-pressed={k === mode}
                onClick={() => set(k)}
              >
                {k}
              </button>
            ),
          )}
        </div>
        {mode === "By horizon" ? (
          <Table
            columns={[
              "Mean absolute error",
              ...horizons.map((n) => "+" + n + " min"),
            ]}
            rows={models.map((m) => [
              label2(m),
              ...horizons.map((n) =>
                mean(group(n).map((r) => Math.abs(r.errors[m]))).toFixed(1),
              ),
            ])}
          />
        ) : (
          <>
            <div className="demo-controls">
              {horizons.map((n) => (
                <button
                  key={n}
                  className="ci-button"
                  aria-pressed={n === h}
                  onClick={() => pick(n)}
                >
                  +{n} min
                </button>
              ))}
            </div>
            {mode === "Grouped by result" ? (
              <>
                <h3>Descriptive · 14 days</h3>
                <Table
                  columns={[
                    "Model",
                    "Pairs",
                    "Mean absolute error",
                    "Bias",
                    "RMSE",
                    "Over 20 low",
                    "Over 20 high",
                  ]}
                  rows={scores.map((r) => [
                    label2(r.m),
                    r.n,
                    r.mae.toFixed(1),
                    r.bias.toFixed(1),
                    r.rmse.toFixed(1),
                    pct(r.low / r.n),
                    pct(r.high / r.n),
                  ])}
                />
              </>
            ) : (
              <>
                <p>
                  Signed forecast errors · Lines span the middle 80%. The point
                  marks the median. The center line is zero, with a common scale
                  of ±200 mg/dL.
                </p>
                {scores.map((r) => {
                  const values = matches
                    .map((p) => p.errors[r.m])
                    .sort((a, b) => a - b);
                  const x2 = (q) =>
                    Math.max(
                      0,
                      Math.min(100, 50 + values[Math.floor(q * r.n)] / 4),
                    );
                  return (
                    <div className="fan" key={r.m}>
                      <span>{label2(r.m)}</span>
                      <div>
                        <i
                          style={{
                            left: x2(0.1) + "%",
                            width: x2(0.9) - x2(0.1) + "%",
                            background: color(r.m),
                          }}
                        />
                        <b style={{ left: x2(0.5) + "%" }} />
                      </div>
                      <span>{r.mae.toFixed(1)} MAE</span>
                    </div>
                  );
                })}
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
function Lab({ s }) {
  const [model, pick] = useState7("ensemble");
  const scores = s.errors(30);
  const r = s.summary(scores, model);
  const descriptions = {
    ml: "Extends a blend of the preceding 15 and 30 minutes of change, with progressively less weight.",
    physiological:
      "Moves the current reading toward a fixed fictional center over time.",
    trend: "Extends the latest 15-minute slope with exponential damping.",
    ensemble: "Combines the smoothed trend and mean reversion at each horizon.",
    persistence: "Holds the last sensor reading constant.",
  };
  return (
    <div className="ci-stack">
      <section className="ci-card">
        <h1>Experiments and model versions</h1>
        <p>
          Local simulation only. These five illustrative methods stand in for
          the private model registry. No model is trained or deployed from this
          screen.
        </p>
      </section>
      <section className="ci-card">
        <h2>Experiment registry</h2>
        <Table
          columns={["Model", "Version", "Status", "Scope"]}
          rows={models.map((m) => [
            <button
              className="ci-button"
              onClick={() => pick(m)}
              aria-pressed={model === m}
            >
              {label2(m)}
            </button>,
            "demo-1",
            "Simulation",
            "14 days",
          ])}
        />
      </section>
      <section className="ci-card">
        <h2>{label2(model)} · +30 min</h2>
        <p>{descriptions[model]}</p>
        <Stats
          rows={[
            ["Matched", r.n],
            ["Mean absolute error", r.mae.toFixed(1) + " mg/dL"],
            ["Bias", r.bias.toFixed(1) + " mg/dL"],
          ]}
        />
        <a
          className="ci-button"
          href={
            link(
              "replay",
              scores.reduce((a, b) =>
                Math.abs(a.errors[model]) >= Math.abs(b.errors[model]) ? a : b,
              ).t,
            ) +
            "&model=" +
            model
          }
        >
          Replay largest miss →
        </a>
      </section>
    </div>
  );
}
function Episodes({ s, query }) {
  const [threshold, pick] = useState7(70);
  const subset = s.episodes.filter((e) => e.threshold === threshold);
  const selected = s.episodes.find(
    (e) =>
      e.start === Number(query.get("at")) &&
      e.threshold === Number(query.get("level")),
  );
  const errors = s
    .errors(30)
    .sort((a, b) => Math.abs(b.errors.ensemble) - Math.abs(a.errors.ensemble))
    .slice(0, 5);
  if (selected) {
    const t = selected.start,
      from = Math.max(start, t - 12 * step),
      to = Math.min(end - step, selected.end + 12 * step);
    return (
      <div className="ci-stack">
        <section className="ci-card">
          <a className="ci-button" href={url("replay/episodes")}>
            ← Episodes
          </a>
          <h1>Episode review</h1>
          <p>
            {time(t)} ET · {selected.threshold < 100 ? "Below" : "Above"}{" "}
            {selected.threshold} mg/dL · {selected.duration} min
          </p>
          <GlucoseChart
            label="Episode review"
            from={from}
            to={to}
            readings={s.glucose.slice(at(from), at(to) + 1)}
            now={t}
            lines={[]}
          />
          <a className="ci-button" href={link("replay", t - 6 * step)}>
            Replay 30 min before onset
          </a>{" "}
          <a className="ci-button" href={link("patterns/timeline", t)}>
            Episode lanes
          </a>
        </section>
        <section className="ci-card">
          <h2>Known at {time(t)}</h2>
          <Table
            columns={["Model", "+15 min", "+30 min", "+60 min"]}
            rows={models.map((m) => [
              label2(m),
              ...[15, 30, 60].map((h) => s.estimates(h)[at(t)][m]),
            ])}
          />
        </section>
      </div>
    );
  }
  return (
    <div className="ci-stack">
      <section className="ci-card">
        <h1>Glucose episodes</h1>
        <p>
          Episodes are grouped by threshold. One event can appear at multiple
          thresholds.
        </p>
        <div className="demo-controls">
          {[70, 54, 180, 250].map((n) => (
            <button
              className="ci-button"
              key={n}
              aria-pressed={threshold === n}
              onClick={() => pick(n)}
            >
              {n < 100 ? "Below" : "Above"} {n} ·{" "}
              {s.episodes.filter((e) => e.threshold === n).length}
            </button>
          ))}
        </div>
      </section>
      <section className="ci-card">
        <h2>Largest +30 minute forecast errors</h2>
        <Table
          columns={["Issue ET", "Ensemble", "Observed", "Error \xB7 mg/dL"]}
          rows={errors.map((r) => [
            <a href={link("replay", r.t)}>{time(r.t)} ↗</a>,
            s.estimates(30)[r.i].ensemble,
            s.rows[r.i + 6][1],
            r.errors.ensemble,
          ])}
        />
      </section>
      <section className="ci-card">
        <h2>Episode record</h2>
        {subset.length ? (
          <Table
            columns={[
              "Onset ET",
              "Duration",
              "Extreme \xB7 mg/dL",
              "End",
              "Review",
            ]}
            rows={subset.map((e) => [
              time(e.start),
              e.duration + " min",
              "nadir" in e ? e.nadir : e.peak,
              e.ended,
              <a
                href={link("replay/episodes", e.start) + "&level=" + threshold}
              >
                Episode review →
              </a>,
            ])}
          />
        ) : (
          <p>No episodes at this threshold.</p>
        )}
      </section>
    </div>
  );
}
function Issue({ s, query, date: date2 }) {
  const [i, seek] = useState7(
    at(Number(query.get("at")) || zonedTime(date2, 12, 30)),
  );
  const [h, horizon] = useState7(30),
    [model, pick] = useState7(
      models.find((m) => m === query.get("model")) || "ensemble",
    );
  const [playing, play] = useState7(false);
  useEffect3(() => {
    if (!playing) return;
    const id = setInterval(() => seek((j) => Math.min(j + 1, 4031)), 1e3);
    return () => clearInterval(id);
  }, [playing]);
  useEffect3(() => {
    if (i === 4031) play(false);
  }, [i]);
  const t = s.rows[i][0];
  return (
    <div className="ci-stack rv">
      <section className="ci-card">
        <h1>{time(t)} ET</h1>
        <p>
          Replay at issue time · Simulated forecasts. Drag to change the issue
          time.
        </p>
        <div className="demo-controls">
          {[-12, -1, 0, 1, 12].map((n) => (
            <button
              key={n}
              disabled={i + n < 0 || i + n > 4031}
              onClick={() => (n ? seek(i + n) : play(!playing))}
            >
              {n
                ? (n > 0 ? "+" : "") + n * 5 + " min"
                : playing
                  ? "Pause"
                  : "Play"}
            </button>
          ))}
        </div>
        <Player
          frame={s.frame(localDate(t))}
          cursor={t}
          model={model}
          horizon={h}
          move={(v) => seek(at(v))}
          setModel={pick}
          setHorizon={horizon}
          dates={dates}
          loadDate={(d, edge) =>
            seek(
              at(zonedTime(d, 0)) +
                (edge === "first" ? 0 : edge === "last" ? 287 : i % 288),
            )
          }
        />
      </section>
      <section className="ci-card">
        <h2>Known at issue time</h2>
        <Table
          columns={["Time ET", "Event", "Amount"]}
          rows={s.events
            .filter((e) => e[0] <= t)
            .slice(-5)
            .reverse()
            .map(([t2, k, v]) => [
              time(t2),
              k === "c" ? "Carbs" : "Bolus",
              v + (k === "c" ? " g" : " U"),
            ])}
        />
      </section>
    </div>
  );
}
function Findings({ s }) {
  const periods = ["Morning", "Midday", "Evening"];
  const groups = periods.map((name, n) => {
    const meals = s.meals.filter(([t]) => {
      const slot = at(t) % 288;
      return (
        (slot < 120 ? 0 : slot < 192 ? 1 : 2) === n &&
        at(t) + 24 < s.rows.length
      );
    });
    const delta = meals.map(([t]) => s.rows[at(t) + 24][1] - s.rows[at(t)][1]);
    return { name, meals, delta };
  });
  return (
    <div className="ci-stack">
      <section className="ci-card">
        <h1>Findings and questions</h1>
        <p>
          Three descriptive comparisons from 14 days. Meals can overlap and
          other events can affect these changes. Open the evidence to inspect
          individual episodes.
        </p>
      </section>
      <div className="cf-layout">
        <div className="ci-stack">
          {groups.map(({ name, meals, delta }) => (
            <section className="ci-card cf-card cf-gray" key={name}>
              <small>
                {name} · Descriptive · {meals.length} entries
              </small>
              <h2>
                Two hours after {name.toLowerCase()} entries, glucose averaged{" "}
                {Math.abs(mean(delta)).toFixed(1)} mg/dL{" "}
                {mean(delta) < 0 ? "below" : "above"} the starting value.
              </h2>
              <details>
                <summary>Evidence, history and episodes</summary>
                <Table
                  columns={["Time ET", "Carbs", "Start", "+2 h", "Replay"]}
                  rows={meals.map(([t, , g]) => [
                    time(t),
                    g + " g",
                    s.rows[at(t)][1],
                    s.rows[at(t) + 24][1],
                    <a href={link("replay", t)}>Open →</a>,
                  ])}
                />
              </details>
            </section>
          ))}
        </div>
        <aside className="ci-card cf-legend">
          <h2>How a class is decided</h2>
          <p>
            All findings here are descriptive. No prospective confirmation or
            causal test was run. Differences use the closest five-minute reading
            to each event.
          </p>
          <a className="ci-button" href={url("patterns/timeline")}>
            Explore timeline →
          </a>
        </aside>
      </div>
    </div>
  );
}
function Grid({ s }) {
  return (
    <section className="ci-card">
      <h1>Time in range by hour</h1>
      <p>
        Percent of readings from 70 to 180 mg/dL. Each block covers three hours
        starting at the time shown, with 36 readings per block. Select a date
        for its day chart.
      </p>
      <div className="matrix">
        <div>
          <b>ET</b>
          {[0, 3, 6, 9, 12, 15, 18, 21].map((n) => (
            <span key={n}>{String(n).padStart(2, "0")}</span>
          ))}
        </div>
        {dates.map((d, i) => (
          <a key={d} href={"#day?date=" + d}>
            <b>Jun {i + 1}</b>
            {Array.from({ length: 8 }, (_, j) => {
              const index = i * 288 + j * 36,
                p = Math.round(
                  (s.rows
                    .slice(index, index + 36)
                    .filter((r) => r[1] >= 70 && r[1] <= 180).length /
                    36) *
                    100,
                );
              return (
                <span
                  key={j}
                  style={{
                    background: "hsl(170 40% " + (15 + 0.55 * p) + "%)",
                    color: p < 56 ? "white" : "#091c19",
                  }}
                >
                  {p}
                </span>
              );
            })}
          </a>
        ))}
      </div>
    </section>
  );
}
function Data({ s }) {
  return (
    <div className="ci-stack">
      <section className="ci-card">
        <h1>Data</h1>
        <p>
          Fresh synthetic data is generated locally on reload or when you choose
          New data.
        </p>
        <Stats
          rows={[
            ["Sensor readings", s.rows.length],
            ["Meal entries", s.meals.length],
            ["Complete days", 14],
          ]}
        />
      </section>
      <section className="ci-card">
        <h2>Analysis readiness</h2>
        <p>
          14 complete days support descriptive comparisons in this simulation.
          No clinical validation or production model results are shown.
        </p>
      </section>
      <section className="ci-card">
        <h2>Source coverage and freshness</h2>
        <Table
          columns={["Source", "Records", "Status"]}
          rows={[
            ["CGM", 4032, "5 min \xB7 complete"],
            ["Carb entries", s.meals.length, "Simulated"],
            ["Boluses", s.events.length - s.meals.length, "Simulated"],
            ["Device connection", "None", "Offline"],
          ]}
        />
      </section>
      <section className="ci-card">
        <h2>History available</h2>
        <p>
          Jun 1–14, 2025 · Eastern time. All pages share one fictional series.
          The SwiftUI screenshots are separate fixed cases.
        </p>
      </section>
      <section className="ci-card">
        <h2>Forecast counts</h2>
        <Table
          columns={["Time ahead", "Issues per model", "Matched targets"]}
          rows={horizons.map((h) => ["+" + h + " min", 4032, 4032 - h / 5])}
        />
      </section>
      <section className="ci-card">
        <h2>Model loads</h2>
        <p>
          Five local mathematical examples replace the personal models. Each
          uses only readings available at issue time.
        </p>
        <a className="ci-button" href={url("models/lab")}>
          View experiment registry
        </a>
      </section>
      <section className="ci-card">
        <h2>HealthKit coverage</h2>
        <p>
          Heart rate, steps, energy, sleep and workouts in Timeline are
          simulated. No health account is linked.
        </p>
      </section>
    </div>
  );
}
function Intelligence(props) {
  const { s, route, query, date: date2, choose } = props;
  const timeline = useMemo2(
    () => (route === "patterns/timeline" ? s.timeline() : null),
    [s, route],
  );
  if (timeline)
    return (
      <TimelineView
        data={timeline}
        handle="simulation"
        horizon={30}
        initialCursor={
          query.get("at")
            ? s.rows[at(Number(query.get("at")) || end)][0]
            : void 0
        }
      />
    );
  const Page =
    {
      "today/live": Live,
      "models/history": Review,
      models: Compare,
      "models/lab": Lab,
      "replay/review": Review,
      "replay/episodes": Episodes,
      replay: Issue,
      patterns: Findings,
      "patterns/overview": Grid,
      data: Data,
    }[route] ?? Today;
  return <Page {...props} />;
}

// demo/website.tsx
import {
  useId as useId3,
  useState as useState12,
  useMemo as useMemo7,
  useRef as useRef6,
  useEffect as useEffect6,
} from "react";

// demo/chart.tsx
import {
  useMemo as useMemo3,
  useRef as useRef4,
  useState as useState8,
} from "react";
import { LinePath, Bar } from "@visx/shape";
import { scaleTime, scaleLinear } from "@visx/scale";
import { AxisBottom, AxisLeft } from "@visx/axis";
import { GridRows } from "@visx/grid";
import { Group } from "@visx/group";
import { curveMonotoneX } from "@visx/curve";
import { ParentSize } from "@visx/responsive";
import { useTooltip } from "@visx/tooltip";
import { localPoint } from "@visx/event";
import { createPortal } from "react-dom";
import { bisector } from "d3-array";

// src/lib/stats-util.ts
function percentile2(sortedAsc, fraction2) {
  if (sortedAsc.length === 0) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const idx = fraction2 * (sortedAsc.length - 1);
  const lower = Math.floor(idx);
  const upper = Math.ceil(idx);
  if (lower === upper) return sortedAsc[lower];
  return (
    sortedAsc[lower] + (sortedAsc[upper] - sortedAsc[lower]) * (idx - lower)
  );
}
function minOf(values) {
  if (values.length === 0) return 0;
  let m = values[0];
  for (let i = 1; i < values.length; i++) {
    if (values[i] < m) m = values[i];
  }
  return m;
}
function maxOf(values) {
  if (values.length === 0) return 0;
  let m = values[0];
  for (let i = 1; i < values.length; i++) {
    if (values[i] > m) m = values[i];
  }
  return m;
}

// src/lib/statistics.ts
function calculateStats(readings) {
  if (readings.length === 0) {
    return {
      count: 0,
      mean: 0,
      median: 0,
      stddev: 0,
      min: 0,
      max: 0,
      gmi: 0,
      cv: 0,
      timeInRange: { veryLow: 0, low: 0, inRange: 0, high: 0, veryHigh: 0 },
    };
  }
  const values = readings.map((r) => r.sgv);
  const n = values.length;
  const mean2 = values.reduce((s, v) => s + v, 0) / n;
  const sorted = [...values].sort((a, b) => a - b);
  const median =
    n % 2 === 1
      ? sorted[Math.floor(n / 2)]
      : Math.round((sorted[n / 2 - 1] + sorted[n / 2]) / 2);
  const variance = values.reduce((s, v) => s + (v - mean2) ** 2, 0) / n;
  const stddev = Math.sqrt(variance);
  const cv = mean2 > 0 ? (stddev / mean2) * 100 : 0;
  const gmi = 3.31 + 0.02392 * mean2;
  let veryLow = 0,
    low = 0,
    inRange = 0,
    high = 0,
    veryHigh = 0;
  for (const v of values) {
    if (v < GLUCOSE_RANGES.URGENT_LOW) veryLow++;
    else if (v < GLUCOSE_RANGES.LOW) low++;
    else if (v <= GLUCOSE_RANGES.TARGET_HIGH) inRange++;
    else if (v <= GLUCOSE_RANGES.HIGH) high++;
    else veryHigh++;
  }
  return {
    count: n,
    mean: Math.round(mean2),
    median,
    stddev: Math.round(stddev),
    min: minOf(values),
    max: maxOf(values),
    gmi: Math.round(gmi * 10) / 10,
    cv: Math.round(cv),
    timeInRange: {
      veryLow: Math.round((veryLow / n) * 100),
      low: Math.round((low / n) * 100),
      inRange: Math.round((inRange / n) * 100),
      high: Math.round((high / n) * 100),
      veryHigh: Math.round((veryHigh / n) * 100),
    },
  };
}
function glucoseColorClass(sgv) {
  if (sgv < GLUCOSE_RANGES.URGENT_LOW) return "text-red-400";
  if (sgv < GLUCOSE_RANGES.LOW) return "text-amber-400";
  if (sgv <= GLUCOSE_RANGES.TARGET_HIGH) return "text-emerald-400";
  if (sgv <= GLUCOSE_RANGES.HIGH) return "text-amber-400";
  return "text-red-400";
}

// src/components/trends/labels.ts
var CHAR_PX = 5.6;
var PAD_PX = 4;
function labelWidth(text) {
  return text.length * CHAR_PX + PAD_PX;
}
function markerText(units, carbs) {
  const parts2 = [];
  if (units && units > 0) parts2.push(`${units.toFixed(1)} U`);
  if (carbs && carbs > 0) parts2.push(`${Math.round(carbs)} g`);
  return parts2.join(" \xB7 ");
}
function mergeMarkers(boluses, carbs, toleranceMs = 2 * 6e4) {
  const out = [];
  const used = /* @__PURE__ */ new Set();
  for (const b of boluses) {
    let grams = b.carbs && b.carbs > 0 ? b.carbs : 0;
    carbs.forEach((c, i) => {
      if (used.has(i)) return;
      if (
        c.id === b.id ||
        (Math.abs(c.ms - b.ms) <= toleranceMs &&
          (grams === 0 || c.grams === grams))
      ) {
        used.add(i);
        if (grams === 0) grams = c.grams;
      }
    });
    out.push({
      id: b.id,
      ms: b.ms,
      units: b.units > 0 ? b.units : void 0,
      carbs: grams > 0 ? grams : void 0,
    });
  }
  carbs.forEach((c, i) => {
    if (!used.has(i)) out.push({ id: c.id, ms: c.ms, carbs: c.grams });
  });
  return out.sort((a, b) => a.ms - b.ms);
}
function placeLabels(items, opts = { minX: 0, maxX: Infinity }) {
  const maxRows = opts.maxRows ?? 3;
  const gap = opts.gap ?? 2;
  const rowEnd = [];
  const placed = [];
  const hidden = [];
  for (const item of [...items].sort((a, b) => a.x - b.x)) {
    const w = labelWidth(item.text);
    let left = item.x - w / 2;
    left = Math.max(opts.minX, Math.min(left, opts.maxX - w));
    let row = 0;
    while (row < maxRows && (rowEnd[row] ?? -Infinity) + gap > left) row++;
    if (row >= maxRows) {
      hidden.push(item);
      continue;
    }
    rowEnd[row] = left + w;
    placed.push({ ...item, row, left, right: left + w });
  }
  return { placed, hidden };
}

// demo/chart.tsx
var margin = { top: 20, right: 16, bottom: 8, left: 44 };
var LABEL_ROWS = 2;
var LABEL_ROW_HEIGHT = 11;
var LABEL_ZONE = LABEL_ROWS * LABEL_ROW_HEIGHT + 2;
var MARKER_ZONE = 30;
var TREATMENT_LANE_HEIGHT = LABEL_ZONE + MARKER_ZONE;
var BASAL_CHART_HEIGHT = 60;
var BASAL_GAP = 4;
var BASAL_MARGIN_BOTTOM = 32;
var Y_MIN = 40;
function basalTop(basals, x2) {
  return Math.ceil(
    Math.max(
      3,
      ...x2.map((r) => r.value ?? 0),
      ...basals.map((b) => b.rate ?? b.absolute ?? 0),
    ),
  );
}
function chartTop(readings, forecasts, predictions, reference) {
  return Math.max(
    350,
    reference?.value ?? 0,
    readings.reduce((max, r) => Math.max(max, r.sgv), 0),
    ...(forecasts ?? [{ points: predictions }]).flatMap((f) =>
      f.points.map((p) => Math.max(p.sgv, p.confidence.high)),
    ),
  );
}
var bisectDate = bisector((d) => d.date).left;
function getStrokeColor(sgv) {
  if (sgv < GLUCOSE_RANGES.URGENT_LOW) return "var(--glucose-urgent-low)";
  if (sgv < GLUCOSE_RANGES.LOW) return "var(--glucose-low)";
  if (sgv <= GLUCOSE_RANGES.TARGET_HIGH) return "var(--glucose-in-range)";
  if (sgv <= GLUCOSE_RANGES.HIGH) return "var(--glucose-high)";
  return "var(--glucose-urgent-high)";
}
function treatmentTime2(t) {
  return t.mills || new Date(t.created_at).getTime();
}
function Chart({
  readings,
  boluses = [],
  carbs = [],
  basals = [],
  x2Basals,
  predictions = [],
  forecasts,
  controlIq = null,
  width,
  height,
}) {
  const { showTooltip, hideTooltip, tooltipData, tooltipOpen } = useTooltip();
  const mousePos = useRef4({ x: 0, y: 0 });
  const [tooltipPos, setTooltipPos] = useState8({ x: 0, y: 0 });
  const innerWidth = width - margin.left - margin.right;
  const totalHeight = height;
  const glucoseHeight =
    totalHeight -
    margin.top -
    TREATMENT_LANE_HEIGHT -
    BASAL_GAP -
    BASAL_CHART_HEIGHT -
    BASAL_MARGIN_BOTTOM -
    margin.bottom;
  const sorted = useMemo3(
    () => [...readings].sort((a, b) => a.date - b.date),
    [readings],
  );
  const series = useMemo3(
    () =>
      forecasts ??
      (predictions.length
        ? [
            {
              key: "forecast",
              color: "var(--prediction-line, oklch(0.7 0.15 250))",
              dash: "6,4",
              points: predictions,
            },
          ]
        : []),
    [forecasts, predictions],
  );
  const xScale = useMemo3(() => {
    if (sorted.length === 0)
      return scaleTime({
        domain: [/* @__PURE__ */ new Date(), /* @__PURE__ */ new Date()],
        range: [0, innerWidth],
      });
    const dataEnd = Math.max(
      sorted[sorted.length - 1].date,
      ...x2Basals.map((row) => Date.parse(row.measured)),
      ...boluses
        .filter((row) => row.enteredBy === "clearsugar2-x2")
        .map(treatmentTime2),
    );
    const domainEnd = Math.max(
      dataEnd,
      ...series
        .filter((s) => s.points.length)
        .map((s) => s.points[s.points.length - 1].timestamp),
      ...(controlIq ? [controlIq.target] : []),
    );
    return scaleTime({
      domain: [new Date(sorted[0].date), new Date(domainEnd)],
      range: [0, innerWidth],
    });
  }, [sorted, series, controlIq, innerWidth, x2Basals, boluses]);
  const [firstTick, lastTick] = xScale.domain();
  const showDates = +lastTick - +firstTick >= 48 * 36e5;
  const tickFormat = new Intl.DateTimeFormat(
    void 0,
    showDates
      ? { timeZone: "America/New_York", month: "short", day: "numeric" }
      : { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" },
  );
  const Y_MAX2 = chartTop(readings, forecasts, predictions, controlIq);
  const maxRate = basalTop(basals, x2Basals);
  const yScale = useMemo3(
    () =>
      scaleLinear({
        domain: [Y_MIN, Y_MAX2],
        range: [glucoseHeight, 0],
        nice: true,
      }),
    [glucoseHeight, Y_MAX2],
  );
  const maxBolus = useMemo3(
    () => Math.max(...boluses.map((b) => b.insulin || 0), 1),
    [boluses],
  );
  const placedLabels = useMemo3(() => {
    const merged = mergeMarkers(
      boluses.map((b) => ({
        id: b._id,
        ms: treatmentTime2(b),
        units: b.insulin || 0,
        carbs: b.carbs,
      })),
      carbs.map((c) => ({
        id: c._id,
        ms: treatmentTime2(c),
        grams: c.carbs || 0,
      })),
    );
    const items = merged
      .filter((m) => (m.units ?? 0) >= 0.05 || (m.carbs ?? 0) > 0)
      .map((m) => ({
        id: m.id,
        x: xScale(new Date(m.ms)),
        text: markerText(m.units, m.carbs),
        units: m.units,
        carbs: m.carbs,
      }))
      .filter((it) => it.x >= 0 && it.x <= innerWidth);
    return placeLabels(items, {
      minX: 0,
      maxX: innerWidth,
      maxRows: LABEL_ROWS,
    }).placed;
  }, [boluses, carbs, xScale, innerWidth]);
  const handleMouseMove = (event) => {
    const point = localPoint(event);
    if (!point) return;
    const x0 = xScale.invert(point.x - margin.left).getTime();
    const idx = bisectDate(sorted, x0, 1);
    const d0 = sorted[idx - 1];
    const d1 = sorted[idx];
    if (!d0) return;
    const d = d1 && x0 - d0.date > d1.date - x0 ? d1 : d0;
    mousePos.current = { x: event.clientX, y: event.clientY };
    setTooltipPos({ x: event.clientX, y: event.clientY });
    showTooltip({
      tooltipData: { kind: "glucose", data: d },
      tooltipLeft: xScale(new Date(d.date)),
      tooltipTop: yScale(d.sgv),
    });
  };
  if (sorted.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-[var(--text-secondary)]"
        style={{ height }}
      >
        No glucose data for this period
      </div>
    );
  }
  return (
    <div className="relative">
      <svg
        className="cs-plot"
        style={{ maxWidth: "none" }}
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
      >
        {/* Treatment lane (top area for bolus/carb markers) */}
        <Group left={margin.left} top={margin.top}>
          {/* Bolus markers — blue bars dropping down from top */}
          {boluses.map((b, i) => {
            const x2 = xScale(new Date(treatmentTime2(b)));
            const units = b.insulin || 0;
            const barH = Math.max(4, (units / maxBolus) * (MARKER_ZONE - 4));
            return (
              <g
                key={`bolus-${i}`}
                onMouseEnter={(e) => {
                  setTooltipPos({ x: e.clientX, y: e.clientY });
                  showTooltip({
                    tooltipData: { kind: "bolus", data: b },
                    tooltipLeft: x2,
                    tooltipTop: 0,
                  });
                }}
                onMouseLeave={hideTooltip}
                onClick={(e) => {
                  e.stopPropagation();
                  setTooltipPos({ x: e.clientX, y: e.clientY });
                  showTooltip({
                    tooltipData: { kind: "bolus", data: b },
                    tooltipLeft: x2,
                    tooltipTop: 0,
                  });
                }}
                style={{ cursor: "pointer" }}
              >
                {/* Invisible hit area for easier tap/click */}
                <rect
                  x={x2 - 12}
                  y={0}
                  width={24}
                  height={TREATMENT_LANE_HEIGHT}
                  fill="transparent"
                />
                <Bar
                  x={x2 - 3}
                  y={TREATMENT_LANE_HEIGHT - barH}
                  width={6}
                  height={barH}
                  fill="var(--insulin-blue)"
                  rx={2}
                  opacity={0.85}
                />
              </g>
            );
          })}

          {/* Carb markers — amber circles */}
          {carbs.map((c, i) => {
            const x2 = xScale(new Date(treatmentTime2(c)));
            const grams = c.carbs || 0;
            const r = Math.max(4, Math.min(12, Math.sqrt(grams) * 1.8));
            return (
              <g
                key={`carb-${i}`}
                onMouseEnter={(e) => {
                  setTooltipPos({ x: e.clientX, y: e.clientY });
                  showTooltip({
                    tooltipData: { kind: "carb", data: c },
                    tooltipLeft: x2,
                    tooltipTop: 0,
                  });
                }}
                onMouseLeave={hideTooltip}
                onClick={(e) => {
                  e.stopPropagation();
                  setTooltipPos({ x: e.clientX, y: e.clientY });
                  showTooltip({
                    tooltipData: { kind: "carb", data: c },
                    tooltipLeft: x2,
                    tooltipTop: 0,
                  });
                }}
                style={{ cursor: "pointer" }}
              >
                {/* Invisible hit area for easier tap/click */}
                <circle
                  cx={x2}
                  cy={TREATMENT_LANE_HEIGHT - 8}
                  r={Math.max(r + 8, 16)}
                  fill="transparent"
                />
                <circle
                  cx={x2}
                  cy={TREATMENT_LANE_HEIGHT - 8}
                  r={r}
                  fill="var(--carb-amber)"
                  opacity={0.7}
                  stroke="var(--carb-amber)"
                  strokeWidth={1}
                  strokeOpacity={0.3}
                />
              </g>
            );
          })}

          {/* One label per moment (a bolus and its carbs read "7.2 U · 36 g"), offset into rows so labels never collide */}
          {placedLabels.map((l) => (
            <text
              key={`label-${l.id}`}
              x={(l.left + l.right) / 2}
              y={LABEL_ZONE - 2 - l.row * LABEL_ROW_HEIGHT}
              textAnchor="middle"
              fill={
                l.units !== void 0 ? "var(--insulin-blue)" : "var(--carb-amber)"
              }
              fontSize={9}
              fontFamily="var(--font-geist-mono)"
              pointerEvents="none"
            >
              {l.text}
            </text>
          ))}

          {/* Divider line between treatment lane and glucose chart */}
          <line
            x1={0}
            x2={innerWidth}
            y1={TREATMENT_LANE_HEIGHT}
            y2={TREATMENT_LANE_HEIGHT}
            stroke="var(--border)"
            strokeWidth={0.5}
          />
        </Group>

        {/* Glucose chart area */}
        <Group left={margin.left} top={margin.top + TREATMENT_LANE_HEIGHT}>
          {/* Target range band (70-180) */}
          <rect
            x={0}
            y={yScale(GLUCOSE_RANGES.TARGET_HIGH)}
            width={innerWidth}
            height={
              yScale(GLUCOSE_RANGES.TARGET_LOW) -
              yScale(GLUCOSE_RANGES.TARGET_HIGH)
            }
            fill="var(--range-band)"
          />

          {/* Threshold lines */}
          <line
            x1={0}
            x2={innerWidth}
            y1={yScale(GLUCOSE_RANGES.URGENT_LOW)}
            y2={yScale(GLUCOSE_RANGES.URGENT_LOW)}
            stroke="var(--glucose-urgent-low)"
            strokeWidth={1}
            strokeDasharray="4,4"
            opacity={0.4}
          />
          <line
            x1={0}
            x2={innerWidth}
            y1={yScale(GLUCOSE_RANGES.HIGH)}
            y2={yScale(GLUCOSE_RANGES.HIGH)}
            stroke="var(--glucose-high)"
            strokeWidth={1}
            strokeDasharray="4,4"
            opacity={0.3}
          />

          {/* Grid */}
          <GridRows
            scale={yScale}
            width={innerWidth}
            stroke="var(--grid-line)"
            numTicks={6}
          />

          {/* Glucose line — color-coded by range */}
          {(() => {
            const segments = [];
            let currentColor = "";
            let currentSegment = [];
            for (const d of sorted) {
              if (
                currentSegment.length &&
                d.date - currentSegment[currentSegment.length - 1].date > 45e4
              ) {
                segments.push({ data: currentSegment, color: currentColor });
                currentSegment = [];
              }
              const color2 = getStrokeColor(d.sgv);
              if (color2 !== currentColor && currentSegment.length > 0) {
                segments.push({
                  data: [...currentSegment],
                  color: currentColor,
                });
                currentSegment = [currentSegment[currentSegment.length - 1]];
              }
              currentSegment.push(d);
              currentColor = color2;
            }
            if (currentSegment.length > 0) {
              segments.push({ data: currentSegment, color: currentColor });
            }
            return segments.map((seg, i) => (
              <LinePath
                key={`seg-${i}`}
                data={seg.data}
                x={(d) => xScale(new Date(d.date))}
                y={(d) => yScale(Math.min(Math.max(d.sgv, Y_MIN), Y_MAX2))}
                stroke={seg.color}
                strokeWidth={2.5}
                curve={curveMonotoneX}
                strokeLinecap="round"
              />
            ));
          })()}

          {/* Color dots at each reading */}
          {sorted.map((d) => (
            <circle
              key={d._id}
              cx={xScale(new Date(d.date))}
              cy={yScale(Math.min(Math.max(d.sgv, Y_MIN), Y_MAX2))}
              r={2.5}
              fill={getStrokeColor(d.sgv)}
              opacity={0.9}
            />
          ))}

          {/* Forecast lines, with the confidence band when one forecast is drawn, and Control-IQ's reference */}
          {(series.length > 0 || controlIq) &&
            sorted.length > 0 &&
            (() => {
              const lastReading = sorted[sorted.length - 1];
              const clampY = (v) =>
                yScale(Math.min(Math.max(v, Y_MIN), Y_MAX2));
              const anchor = {
                timestamp: lastReading.date,
                sgv: lastReading.sgv,
                confidence: { low: lastReading.sgv, high: lastReading.sgv },
              };
              const futureX = xScale(new Date(lastReading.date));
              const LOW_CONF_MIN = 120;
              const offsetMin = (ts) => (ts - lastReading.date) / 6e4;
              const bandPath = (pts) =>
                [
                  ...pts.map(
                    (p, i) =>
                      `${i === 0 ? "M" : "L"} ${xScale(new Date(p.timestamp))} ${clampY(p.confidence.high)}`,
                  ),
                  ...pts
                    .slice()
                    .reverse()
                    .map(
                      (p) =>
                        `L ${xScale(new Date(p.timestamp))} ${clampY(p.confidence.low)}`,
                    ),
                  "Z",
                ].join(" ");
              const farStarts = [];
              return (
                <>
                  {/* Subtle future zone overlay */}
                  <rect
                    x={futureX}
                    y={0}
                    width={Math.max(0, innerWidth - futureX)}
                    height={glucoseHeight}
                    fill="var(--text-secondary)"
                    opacity={0.03}
                  />

                  {series.map((fc) => {
                    if (!fc.points.length) return null;
                    const predData = [anchor, ...fc.points];
                    let splitIdx = predData.length;
                    for (let i = 0; i < predData.length; i++) {
                      if (offsetMin(predData[i].timestamp) >= LOW_CONF_MIN) {
                        splitIdx = i;
                        break;
                      }
                    }
                    const hasFar = splitIdx < predData.length;
                    const nearData = predData.slice(
                      0,
                      hasFar ? splitIdx + 1 : predData.length,
                    );
                    const farData = hasFar ? predData.slice(splitIdx - 1) : [];
                    if (hasFar)
                      farStarts.push(
                        xScale(new Date(predData[splitIdx].timestamp)),
                      );
                    const last = fc.points[fc.points.length - 1];
                    const faded = offsetMin(last.timestamp) >= LOW_CONF_MIN;
                    return (
                      <g key={fc.key} data-forecast={fc.key}>
                        {fc.band && (
                          <>
                            <path
                              d={bandPath(nearData)}
                              fill={fc.color}
                              opacity={0.18}
                            />
                            {hasFar && (
                              <path
                                d={bandPath(farData)}
                                fill={fc.color}
                                opacity={0.07}
                              />
                            )}
                          </>
                        )}
                        <LinePath
                          data={nearData}
                          x={(d) => xScale(new Date(d.timestamp))}
                          y={(d) => clampY(d.sgv)}
                          stroke={fc.color}
                          strokeWidth={2}
                          strokeDasharray={fc.dash}
                          curve={curveMonotoneX}
                          strokeLinecap="round"
                          opacity={0.85}
                        />
                        {hasFar && (
                          <LinePath
                            data={farData}
                            x={(d) => xScale(new Date(d.timestamp))}
                            y={(d) => clampY(d.sgv)}
                            stroke={fc.color}
                            strokeWidth={1.5}
                            strokeDasharray="2,4"
                            curve={curveMonotoneX}
                            strokeLinecap="round"
                            opacity={0.35}
                          />
                        )}
                        <circle
                          cx={xScale(new Date(last.timestamp))}
                          cy={clampY(last.sgv)}
                          r={4}
                          fill={fc.color}
                          stroke="var(--background)"
                          strokeWidth={1.5}
                          opacity={faded ? 0.4 : 0.95}
                        />
                      </g>
                    );
                  })}

                  {/* Control-IQ: dotted reference to an open marker at its own +30 point */}
                  {controlIq && (
                    <g data-forecast="controliq">
                      <line
                        x1={futureX}
                        y1={clampY(lastReading.sgv)}
                        x2={xScale(new Date(controlIq.target))}
                        y2={clampY(controlIq.value)}
                        stroke="var(--forecast-controliq)"
                        strokeWidth={1.75}
                        strokeDasharray="1,4"
                        strokeLinecap="round"
                      />
                      <circle
                        cx={xScale(new Date(controlIq.target))}
                        cy={clampY(controlIq.value)}
                        r={4.5}
                        fill="var(--background)"
                        stroke="var(--forecast-controliq)"
                        strokeWidth={2}
                      />
                    </g>
                  )}

                  {/* Low-confidence caption at the earliest >=2h boundary */}
                  {farStarts.length > 0 && (
                    <text
                      x={Math.min(...farStarts) + 4}
                      y={10}
                      fill="var(--text-secondary)"
                      fontSize={9}
                      fontFamily="var(--font-geist-mono)"
                      opacity={0.6}
                    >
                      ≥2 h: low confidence
                    </text>
                  )}
                </>
              );
            })()}

          {/* Axes */}
          <AxisLeft
            scale={yScale}
            numTicks={6}
            stroke="var(--border)"
            tickStroke="var(--border)"
            tickLabelProps={() => ({
              fill: "var(--text-secondary)",
              fontSize: 11,
              fontFamily: "var(--font-geist-mono)",
              textAnchor: "end",
              dx: -4,
              dy: 3,
            })}
          />
          {/* Tooltip hover zone */}
          <rect
            width={innerWidth}
            height={glucoseHeight}
            fill="transparent"
            onMouseMove={handleMouseMove}
            onMouseLeave={hideTooltip}
          />

          {/* Tooltip crosshair */}
          {tooltipOpen && tooltipData?.kind === "glucose" && (
            <>
              <line
                x1={xScale(new Date(tooltipData.data.date))}
                x2={xScale(new Date(tooltipData.data.date))}
                y1={0}
                y2={glucoseHeight}
                stroke="var(--text-secondary)"
                strokeWidth={1}
                strokeDasharray="2,2"
                opacity={0.5}
              />
              <circle
                cx={xScale(new Date(tooltipData.data.date))}
                cy={yScale(
                  Math.min(Math.max(tooltipData.data.sgv, Y_MIN), Y_MAX2),
                )}
                r={5}
                fill={getStrokeColor(tooltipData.data.sgv)}
                stroke="var(--background)"
                strokeWidth={2}
              />
            </>
          )}
        </Group>

        {/* ── Basal Rate Panel (separate Y-axis: U/hr) ── */}
        <Group
          left={margin.left}
          top={margin.top + TREATMENT_LANE_HEIGHT + glucoseHeight + BASAL_GAP}
        >
          {/* Basal panel background */}
          <rect
            x={0}
            y={0}
            width={innerWidth}
            height={BASAL_CHART_HEIGHT}
            fill="var(--bg-surface)"
            opacity={0.5}
          />

          {/* Basal rate stepped area + step line */}
          {basals.length > 0 &&
            (() => {
              const sortedBasals = [...basals].sort(
                (a, b) => treatmentTime2(a) - treatmentTime2(b),
              );
              return sortedBasals.map((b, i) => {
                const rate = b.rate ?? b.absolute;
                if (rate == null) return null;
                const start2 = treatmentTime2(b);
                const end2 = Math.min(
                  sorted[sorted.length - 1].date,
                  start2 + Math.max(0, b.duration ?? 0) * 6e4,
                  sortedBasals[i + 1]
                    ? treatmentTime2(sortedBasals[i + 1])
                    : Infinity,
                );
                const x2 = xScale(new Date(start2)),
                  stop = xScale(new Date(end2));
                const y = BASAL_CHART_HEIGHT * (1 - rate / maxRate);
                return end2 <= start2 ? (
                  <circle
                    key={i}
                    cx={x2}
                    cy={y}
                    r={2}
                    fill="var(--insulin-blue)"
                  />
                ) : (
                  <g key={i}>
                    <rect
                      x={x2}
                      width={stop - x2}
                      y={y}
                      height={BASAL_CHART_HEIGHT - y}
                      fill="var(--insulin-blue)"
                      opacity={0.35}
                    />
                    <line
                      x1={x2}
                      x2={stop}
                      y1={y}
                      y2={y}
                      stroke="var(--insulin-blue)"
                      strokeWidth={1.5}
                    />
                  </g>
                );
              });
            })()}

          {/* Basal Y-axis label */}
          <text
            x={-8}
            y={-12}
            textAnchor="end"
            dominantBaseline="central"
            fill="var(--text-secondary)"
            fontSize={10}
            fontFamily="var(--font-geist-mono)"
          >
            U/hr
          </text>

          {/* Basal Y-axis ticks */}
          {[0, maxRate / 3, (maxRate * 2) / 3, maxRate].map((rate) => {
            const y =
              BASAL_CHART_HEIGHT - (rate / maxRate) * BASAL_CHART_HEIGHT;
            return (
              <g key={`basal-tick-${rate}`}>
                <line
                  x1={0}
                  x2={innerWidth}
                  y1={y}
                  y2={y}
                  stroke="var(--grid-line)"
                  strokeWidth={0.5}
                />
                <text
                  x={-4}
                  y={y}
                  textAnchor="end"
                  dominantBaseline="central"
                  fill="var(--text-secondary)"
                  fontSize={9}
                  fontFamily="var(--font-geist-mono)"
                  opacity={0.6}
                >
                  {Number(rate.toFixed(1))}
                </text>
              </g>
            );
          })}
          {x2Basals.map((row) => {
            const time2 = new Date(row.measured);
            const x2 = xScale(time2);
            if (row.value === null || x2 < 0 || x2 > innerWidth) return null;
            return (
              <circle
                key={row.identifier}
                cx={x2}
                cy={BASAL_CHART_HEIGHT * (1 - row.value / maxRate)}
                r={2.4}
                fill="#60a5fa"
                stroke="var(--bg-surface)"
                strokeWidth={0.7}
              >
                <title>{`${row.value.toFixed(2)} U/h \xB7 X2 \xB7 ${time2.toLocaleTimeString([], { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" })}`}</title>
              </circle>
            );
          })}

          {/* X-axis (shared time axis at bottom of basal panel) */}
          <AxisBottom
            scale={xScale}
            top={BASAL_CHART_HEIGHT}
            numTicks={Math.max(3, Math.floor(innerWidth / 78))}
            tickFormat={(value) => tickFormat.format(value)}
            stroke="var(--border)"
            tickStroke="var(--border)"
            tickLabelProps={() => ({
              fill: "var(--text-secondary)",
              fontSize: 11,
              fontFamily: "var(--font-geist-mono)",
              textAnchor: "middle",
              dy: 4,
            })}
          />
        </Group>
      </svg>

      {/* Tooltip — rendered as portal to avoid scroll container clipping */}
      {tooltipOpen &&
        tooltipData &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed z-50 pointer-events-none bg-[var(--bg-elevated)] border border-[var(--border)] rounded-lg shadow-xl px-3 py-2"
            style={{
              left: tooltipPos.x + 12,
              top: tooltipPos.y - 8,
              color: "var(--foreground)",
              fontSize: 13,
              fontFamily: "var(--font-geist-sans)",
            }}
          >
            {tooltipData.kind === "glucose" && (
              <>
                <div className="flex items-baseline gap-2">
                  <span
                    className={`text-lg font-semibold tabular-nums ${glucoseColorClass(tooltipData.data.sgv)}`}
                  >
                    {tooltipData.data.sgv}
                  </span>
                  <span className="text-[var(--text-secondary)]">
                    {TREND_ARROWS[tooltipData.data.direction]}
                  </span>
                </div>
                <div className="text-xs text-[var(--text-secondary)] font-[family-name:var(--font-geist-mono)]">
                  {new Date(tooltipData.data.date).toLocaleTimeString([], {
                    timeZone: "America/New_York",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </div>
              </>
            )}
            {tooltipData.kind === "bolus" && (
              <>
                <div className="flex items-baseline gap-1">
                  <span className="text-lg font-semibold tabular-nums text-[var(--insulin-blue)]">
                    {tooltipData.data.insulin}U
                  </span>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {tooltipData.data.enteredBy === "clearsugar2-x2"
                      ? "confirmed X2 bolus"
                      : "bolus"}
                  </span>
                </div>
                {stoppedBolusLabel(tooltipData.data) && (
                  <div className="text-xs font-medium text-[var(--carb-amber)]">
                    {stoppedBolusLabel(tooltipData.data)}
                  </div>
                )}
                <div className="text-xs text-[var(--text-secondary)] font-[family-name:var(--font-geist-mono)]">
                  {new Date(
                    treatmentTime2(tooltipData.data),
                  ).toLocaleTimeString([], {
                    timeZone: "America/New_York",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </div>
              </>
            )}
            {tooltipData.kind === "carb" && (
              <>
                <div className="flex items-baseline gap-1">
                  <span className="text-lg font-semibold tabular-nums text-[var(--carb-amber)]">
                    {tooltipData.data.carbs}g
                  </span>
                  <span className="text-xs text-[var(--text-secondary)]">
                    carbs
                  </span>
                </div>
                {stoppedBolusLabel(tooltipData.data) && (
                  <div className="text-xs font-medium text-[var(--carb-amber)]">
                    {stoppedBolusLabel(tooltipData.data)}
                  </div>
                )}
                <div className="text-xs text-[var(--text-secondary)] font-[family-name:var(--font-geist-mono)]">
                  {new Date(
                    treatmentTime2(tooltipData.data),
                  ).toLocaleTimeString([], {
                    timeZone: "America/New_York",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </div>
              </>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
var MIN_PX_PER_HOUR = 80;
function GlucoseChart2({
  readings,
  boluses = [],
  carbs = [],
  basals = [],
  x2Basals = [],
  predictions = [],
  forecasts,
  controlIq = null,
  height = 440,
}) {
  return (
    <>
      <ParentSize>
        {({ width: containerWidth }) => {
          if (containerWidth <= 0) return null;
          const sorted = [...readings].sort((a, b) => a.date - b.date);
          const dataEnd = sorted.at(-1)?.date ?? 0;
          const predEnd = Math.max(
            dataEnd,
            ...(forecasts ?? [{ points: predictions }])
              .filter((f) => f.points.length)
              .map((f) => f.points[f.points.length - 1].timestamp),
            ...(controlIq ? [controlIq.target] : []),
          );
          const hoursSpan =
            sorted.length > 1
              ? (Math.max(dataEnd, predEnd) - sorted[0].date) / 36e5
              : 3;
          const minWidth =
            hoursSpan >= 48
              ? containerWidth
              : Math.max(
                  containerWidth,
                  hoursSpan * MIN_PX_PER_HOUR + margin.left + margin.right,
                );
          const isScrollable = minWidth > containerWidth;
          const glucoseHeight =
            height -
            margin.top -
            TREATMENT_LANE_HEIGHT -
            BASAL_GAP -
            BASAL_CHART_HEIGHT -
            BASAL_MARGIN_BOTTOM -
            margin.bottom;
          const maxRate = basalTop(basals, x2Basals);
          const Y_MAX2 = chartTop(readings, forecasts, predictions, controlIq);
          const yScale = scaleLinear({
            domain: [Y_MIN, Y_MAX2],
            range: [glucoseHeight, 0],
            nice: true,
          });
          return (
            <div className="relative">
              {/* Sticky Y-axis overlay — stays fixed when scrolling */}
              {isScrollable && (
                <svg
                  width={margin.left}
                  height={height}
                  className="absolute left-0 top-0 z-[5] pointer-events-none"
                  style={{ background: "var(--bg-surface)" }}
                >
                  <Group
                    left={margin.left - 1}
                    top={margin.top + TREATMENT_LANE_HEIGHT}
                  >
                    <AxisLeft
                      scale={yScale}
                      numTicks={6}
                      stroke="var(--border)"
                      tickStroke="var(--border)"
                      tickLabelProps={() => ({
                        fill: "var(--text-secondary)",
                        fontSize: 11,
                        fontFamily: "var(--font-geist-mono)",
                        textAnchor: "end",
                        dx: -4,
                        dy: 3,
                      })}
                    />
                  </Group>
                  {/* Basal Y-axis label */}
                  <Group
                    left={margin.left - 1}
                    top={
                      margin.top +
                      TREATMENT_LANE_HEIGHT +
                      glucoseHeight +
                      BASAL_GAP
                    }
                  >
                    <text
                      x={-8}
                      y={-12}
                      textAnchor="end"
                      dominantBaseline="central"
                      fill="var(--text-secondary)"
                      fontSize={10}
                      fontFamily="var(--font-geist-mono)"
                    >
                      U/hr
                    </text>
                    {[0, 1, 2, 3].map((i) => (
                      <text
                        key={i}
                        x={-4}
                        y={BASAL_CHART_HEIGHT * (1 - i / 3)}
                        textAnchor="end"
                        dominantBaseline="central"
                        fill="var(--text-secondary)"
                        fontSize={10}
                      >
                        {Number(((i * maxRate) / 3).toFixed(1))}
                      </text>
                    ))}
                  </Group>
                </svg>
              )}
              <div
                ref={(element) => {
                  if (element) element.scrollLeft = element.scrollWidth;
                }}
                className={`${isScrollable ? "overflow-x-auto" : ""}`}
                style={{
                  WebkitOverflowScrolling: "touch",
                  scrollbarWidth: "thin",
                  scrollbarColor: "var(--border) transparent",
                }}
              >
                <Chart
                  readings={readings}
                  boluses={boluses}
                  carbs={carbs}
                  basals={basals}
                  x2Basals={x2Basals}
                  predictions={predictions}
                  forecasts={forecasts}
                  controlIq={controlIq}
                  width={minWidth}
                  height={height}
                />
              </div>
            </div>
          );
        }}
      </ParentSize>
      {(boluses.length > 0 || carbs.length > 0) && (
        <details className="text-xs p-2">
          <summary>
            Treatment times and amounts · marker sizes are approximate
          </summary>
          <ol>
            {[
              ...boluses.map((b) => ({
                t: treatmentTime2(b),
                label: (b.insulin ?? 0) + " U",
              })),
              ...carbs.map((c) => ({
                t: treatmentTime2(c),
                label: (c.carbs ?? 0) + " g",
              })),
            ]
              .sort((a, b) => a.t - b.t)
              .map((item, i) => (
                <li key={i}>
                  {new Date(item.t).toLocaleString("en-US", {
                    timeZone: "America/New_York",
                  })}{" "}
                  · {item.label}
                </li>
              ))}
          </ol>
        </details>
      )}
    </>
  );
}

// demo/patterns.tsx
import { useMemo as useMemo5, useState as useState10 } from "react";

// src/lib/trends.ts
function computeAGP(readings) {
  const buckets = /* @__PURE__ */ new Map();
  for (let m = 0; m < 1440; m += 30) {
    buckets.set(m, []);
  }
  for (const r of readings) {
    const d = new Date(r.date);
    const mins = localHour(d) * 60 + d.getMinutes();
    const slot = Math.floor(mins / 30) * 30;
    buckets.get(slot)?.push(r.sgv);
  }
  const slots = [];
  for (const [minuteOfDay, values] of buckets) {
    if (values.length === 0) {
      slots.push({
        minuteOfDay,
        p10: 0,
        p25: 0,
        p50: 0,
        p75: 0,
        p90: 0,
        count: 0,
      });
      continue;
    }
    values.sort((a, b) => a - b);
    slots.push({
      minuteOfDay,
      p10: percentile2(values, 0.1),
      p25: percentile2(values, 0.25),
      p50: percentile2(values, 0.5),
      p75: percentile2(values, 0.75),
      p90: percentile2(values, 0.9),
      count: values.length,
    });
  }
  return slots.sort((a, b) => a.minuteOfDay - b.minuteOfDay);
}

// src/components/charts/AGPChart.tsx
import { useMemo as useMemo4 } from "react";
import { AreaClosed, LinePath as LinePath2 } from "@visx/shape";
import { scaleLinear as scaleLinear2 } from "@visx/scale";
import { AxisBottom as AxisBottom2, AxisLeft as AxisLeft2 } from "@visx/axis";
import { GridRows as GridRows2 } from "@visx/grid";
import { Group as Group2 } from "@visx/group";
import { curveMonotoneX as curveMonotoneX2 } from "@visx/curve";
import { ParentSize as ParentSize2 } from "@visx/responsive";
var margin2 = { top: 16, right: 16, bottom: 40, left: 44 };
var Y_MIN2 = 40;
var Y_MAX = 350;
var TIME_LABELS = [
  { min: 0, label: "12a" },
  { min: 180, label: "3a" },
  { min: 360, label: "6a" },
  { min: 540, label: "9a" },
  { min: 720, label: "12p" },
  { min: 900, label: "3p" },
  { min: 1080, label: "6p" },
  { min: 1260, label: "9p" },
  { min: 1440, label: "" },
];
function Chart2({ slots, width, height }) {
  const innerWidth = width - margin2.left - margin2.right;
  const innerHeight = height - margin2.top - margin2.bottom;
  const validSlots = useMemo4(() => slots.filter((s) => s.count > 0), [slots]);
  const xScale = useMemo4(
    () => scaleLinear2({ domain: [0, 1440], range: [0, innerWidth] }),
    [innerWidth],
  );
  const yScale = useMemo4(
    () =>
      scaleLinear2({
        domain: [Y_MIN2, Y_MAX],
        range: [innerHeight, 0],
        nice: true,
      }),
    [innerHeight],
  );
  if (validSlots.length < 4) {
    return (
      <div
        className="flex items-center justify-center text-[var(--text-secondary)]"
        style={{ height }}
      >
        Not enough data for AGP profile (need at least 7 days)
      </div>
    );
  }
  return (
    <svg width={width} height={height}>
      <Group2 left={margin2.left} top={margin2.top}>
        {/* Target range band */}
        <rect
          x={0}
          y={yScale(GLUCOSE_RANGES.TARGET_HIGH)}
          width={innerWidth}
          height={
            yScale(GLUCOSE_RANGES.TARGET_LOW) -
            yScale(GLUCOSE_RANGES.TARGET_HIGH)
          }
          fill="var(--range-band)"
        />

        <GridRows2
          scale={yScale}
          width={innerWidth}
          stroke="var(--grid-line)"
          numTicks={6}
        />

        {/* P10-P90 band (lightest) */}
        <AreaClosed
          data={validSlots}
          x={(d) => xScale(d.minuteOfDay)}
          y0={(d) => yScale(Math.min(d.p10, Y_MAX))}
          y1={(d) => yScale(Math.min(d.p90, Y_MAX))}
          yScale={yScale}
          curve={curveMonotoneX2}
          fill="var(--accent)"
          opacity={0.08}
        />

        {/* P25-P75 band (medium) */}
        <AreaClosed
          data={validSlots}
          x={(d) => xScale(d.minuteOfDay)}
          y0={(d) => yScale(Math.min(d.p25, Y_MAX))}
          y1={(d) => yScale(Math.min(d.p75, Y_MAX))}
          yScale={yScale}
          curve={curveMonotoneX2}
          fill="var(--accent)"
          opacity={0.15}
        />

        {/* P50 median line */}
        <LinePath2
          data={validSlots}
          x={(d) => xScale(d.minuteOfDay)}
          y={(d) => yScale(Math.min(Math.max(d.p50, Y_MIN2), Y_MAX))}
          stroke="var(--accent)"
          strokeWidth={2.5}
          curve={curveMonotoneX2}
          strokeLinecap="round"
        />

        {/* P10 and P90 dashed lines */}
        <LinePath2
          data={validSlots}
          x={(d) => xScale(d.minuteOfDay)}
          y={(d) => yScale(Math.min(Math.max(d.p10, Y_MIN2), Y_MAX))}
          stroke="var(--accent)"
          strokeWidth={1}
          strokeDasharray="3,3"
          curve={curveMonotoneX2}
          opacity={0.4}
        />
        <LinePath2
          data={validSlots}
          x={(d) => xScale(d.minuteOfDay)}
          y={(d) => yScale(Math.min(Math.max(d.p90, Y_MIN2), Y_MAX))}
          stroke="var(--accent)"
          strokeWidth={1}
          strokeDasharray="3,3"
          curve={curveMonotoneX2}
          opacity={0.4}
        />

        {/* Threshold lines */}
        <line
          x1={0}
          x2={innerWidth}
          y1={yScale(GLUCOSE_RANGES.URGENT_LOW)}
          y2={yScale(GLUCOSE_RANGES.URGENT_LOW)}
          stroke="var(--glucose-urgent-low)"
          strokeWidth={1}
          strokeDasharray="4,4"
          opacity={0.3}
        />
        <line
          x1={0}
          x2={innerWidth}
          y1={yScale(GLUCOSE_RANGES.HIGH)}
          y2={yScale(GLUCOSE_RANGES.HIGH)}
          stroke="var(--glucose-high)"
          strokeWidth={1}
          strokeDasharray="4,4"
          opacity={0.2}
        />

        {/* Y axis */}
        <AxisLeft2
          scale={yScale}
          numTicks={6}
          stroke="var(--border)"
          tickStroke="var(--border)"
          tickLabelProps={() => ({
            fill: "var(--text-secondary)",
            fontSize: 11,
            fontFamily: "var(--font-geist-mono)",
            textAnchor: "end",
            dx: -4,
            dy: 3,
          })}
        />

        {/* X axis — time of day */}
        <AxisBottom2
          scale={xScale}
          top={innerHeight}
          stroke="var(--border)"
          tickStroke="var(--border)"
          tickValues={TIME_LABELS.map((t) => t.min)}
          tickFormat={(v) => TIME_LABELS.find((t) => t.min === v)?.label || ""}
          tickLabelProps={() => ({
            fill: "var(--text-secondary)",
            fontSize: 11,
            fontFamily: "var(--font-geist-mono)",
            textAnchor: "middle",
            dy: 4,
          })}
        />

        {/* Legend */}
        <g transform={`translate(${innerWidth - 120}, 8)`}>
          <rect
            width={115}
            height={52}
            rx={6}
            fill="var(--bg-elevated)"
            opacity={0.9}
          />
          <line
            x1={8}
            x2={28}
            y1={14}
            stroke="var(--accent)"
            strokeWidth={2.5}
          />
          <text x={32} y={17} fill="var(--text-secondary)" fontSize={10}>
            Median (p50)
          </text>
          <rect
            x={8}
            y={24}
            width={20}
            height={8}
            fill="var(--accent)"
            opacity={0.15}
            rx={2}
          />
          <text x={32} y={31} fill="var(--text-secondary)" fontSize={10}>
            p25–p75
          </text>
          <rect
            x={8}
            y={38}
            width={20}
            height={8}
            fill="var(--accent)"
            opacity={0.08}
            rx={2}
          />
          <text x={32} y={45} fill="var(--text-secondary)" fontSize={10}>
            p10–p90
          </text>
        </g>
      </Group2>
    </svg>
  );
}
function AGPChart({ slots, height = 300 }) {
  return (
    <ParentSize2>
      {({ width }) =>
        width > 0 ? (
          <Chart2 slots={slots} width={width} height={height} />
        ) : null
      }
    </ParentSize2>
  );
}

// src/components/dashboard/StatsGrid.tsx
function StatCard({ label: label3, value, unit, detail }) {
  return (
    <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] p-4 hover:border-[var(--border-hover)] transition-colors">
      <div className="text-xs text-[var(--text-secondary)] uppercase tracking-wider mb-1">
        {label3}
      </div>
      <div className="flex items-baseline gap-1">
        <span className="text-2xl font-semibold tabular-nums">{value}</span>
        {unit && (
          <span className="text-sm text-[var(--text-secondary)]">{unit}</span>
        )}
      </div>
      {detail && (
        <div className="text-xs text-[var(--text-secondary)] mt-1">
          {detail}
        </div>
      )}
    </div>
  );
}
function TIRBar({ stats }) {
  const { timeInRange: tir } = stats;
  const segments = [
    { pct: tir.veryLow, color: "var(--glucose-urgent-low)", label: "<54" },
    { pct: tir.low, color: "var(--glucose-low)", label: "54-70" },
    { pct: tir.inRange, color: "var(--glucose-in-range)", label: "70-180" },
    { pct: tir.high, color: "var(--glucose-high)", label: "180-250" },
    { pct: tir.veryHigh, color: "var(--glucose-urgent-high)", label: ">250" },
  ];
  return (
    <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] p-4 hover:border-[var(--border-hover)] transition-colors">
      <div className="text-xs text-[var(--text-secondary)] uppercase tracking-wider mb-3">
        Time in Range
      </div>

      {/* Large percentage */}
      <div className="flex items-baseline gap-1 mb-3">
        <span className="text-3xl font-semibold tabular-nums text-[var(--glucose-in-range)]">
          {tir.inRange}%
        </span>
        <span className="text-sm text-[var(--text-secondary)]">in range</span>
      </div>

      {/* Stacked bar */}
      <div className="h-3 rounded-full overflow-hidden flex bg-[var(--bg-elevated)]">
        {segments.map(
          (seg) =>
            seg.pct > 0 && (
              <div
                key={seg.label}
                style={{
                  width: `${seg.pct}%`,
                  backgroundColor: seg.color,
                }}
                title={`${seg.label}: ${seg.pct}%`}
              />
            ),
        )}
      </div>

      {/* Legend */}
      <div className="flex justify-between mt-2 text-[10px] text-[var(--text-secondary)] font-[family-name:var(--font-geist-mono)]">
        {segments.map((seg) => (
          <span key={seg.label}>
            {seg.label}: {seg.pct}%
          </span>
        ))}
      </div>
    </div>
  );
}
function StatsGrid({ stats, hours }) {
  if (!stats || stats.count === 0) {
    return (
      <div className="text-[var(--text-secondary)] text-sm p-4">
        Calculating statistics...
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <TIRBar stats={stats} />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard
          label="Average"
          value={stats.mean}
          unit="mg/dL"
          detail={`${hours}h average`}
        />
        <StatCard
          label="GMI"
          value={stats.gmi.toFixed(1)}
          unit="%"
          detail="Est. A1c"
        />
        <StatCard
          label="CV"
          value={stats.cv}
          unit="%"
          detail={stats.cv <= 36 ? "\u2713 Stable" : "Variable"}
        />
        <StatCard
          label="Readings"
          value={stats.count}
          detail={`${hours}h period`}
        />
      </div>
    </div>
  );
}

// demo/glucose.ts
function tirByHour(readings, minCount = 5) {
  const n = new Array(24).fill(0),
    inRange = new Array(24).fill(0);
  for (const r of readings) {
    const h = localHour(r.date);
    n[h]++;
    if (
      r.sgv >= GLUCOSE_RANGES.TARGET_LOW &&
      r.sgv <= GLUCOSE_RANGES.TARGET_HIGH
    )
      inRange[h]++;
  }
  return n.map((count2, hour) => ({
    hour,
    count: count2,
    pct: count2 >= minCount ? Math.round((inRange[hour] / count2) * 100) : null,
  }));
}

// src/components/trends/format.ts
var TZ = "America/New_York";
var timeFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  hour: "numeric",
  minute: "2-digit",
});
var hourFmt2 = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  hour: "numeric",
});
var dayFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  weekday: "short",
  month: "short",
  day: "numeric",
});
var fmtTime = (ms) => timeFmt.format(ms);
var fmtHourTick = (ms) => hourFmt2.format(ms);
var fmtDay = (key) => dayFmt.format(Date.parse(key + "T12:00:00Z"));
function hourLabel(h) {
  if (h === 0) return "12a";
  if (h === 12) return "12p";
  return h < 12 ? `${h}a` : `${h - 12}p`;
}
function linear(d0, d1, r0, r1) {
  const k = (r1 - r0) / (d1 - d0 || 1);
  const f = (v) => r0 + (v - d0) * k;
  f.invert = (px) => d0 + (px - r0) / (k || 1);
  return f;
}

// demo/HourlyChart.tsx
import { useState as useState9 } from "react";
import { ParentSize as ParentSize3 } from "@visx/responsive";
var H2 = 170;
var M = { top: 10, right: 10, bottom: 22, left: 38 };
function Inner({
  width,
  data,
  kind,
  color: color2,
  unit,
  max: fixedMax,
  percent: percent2,
}) {
  const [hover, setHover] = useState9(null);
  const w = Math.max(100, width - M.left - M.right);
  const h = H2 - M.top - M.bottom;
  const max =
    fixedMax ??
    Math.max(0.1, ...data.map((d) => Math.max(d.v ?? 0, d.hi ?? 0))) * 1.12;
  const x2 = linear(0, 24, 0, w);
  const y = linear(0, max, h, 0);
  const cx = (hour) => x2(hour + 0.5);
  const present = data.filter((d) => d.v !== null);
  const path = present
    .map(
      (d, i) =>
        `${i && d.hour === present[i - 1].hour + 1 ? "L" : "M"}${cx(d.hour).toFixed(1)},${y(d.v).toFixed(1)}`,
    )
    .join("");
  const band = data.filter((d) => d.lo != null && d.hi != null);
  const bandPath = runs(band, (d) => d.hour, 1)
    .map(
      (band2) =>
        band2
          .map((d, i) => `${i ? "L" : "M"}${cx(d.hour)},${y(d.hi)}`)
          .join("") +
        [...band2]
          .reverse()
          .map((d) => `L${cx(d.hour)},${y(d.lo)}`)
          .join("") +
        "Z",
    )
    .join("");
  const fmt2 = (v) =>
    percent2
      ? `${Math.round(v)}%`
      : max < 3
        ? v.toFixed(2)
        : max < 30
          ? v.toFixed(1)
          : String(Math.round(v));
  const ticks = [0, max / 2, max];
  const hd = hover !== null ? data[hover] : null;
  return (
    <div className="relative" style={{ width, height: H2 }}>
      <svg
        className="cs-plot"
        viewBox={`0 0 ${width} ${H2}`}
        width={width}
        height={H2}
      >
        <g transform={`translate(${M.left},${M.top})`}>
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={0}
                x2={w}
                y1={y(t)}
                y2={y(t)}
                stroke="var(--grid-line)"
                strokeWidth={0.5}
              />
              <text
                x={-6}
                y={y(t) + 3}
                textAnchor="end"
                fontSize={9}
                fill="var(--text-secondary)"
              >
                {fmt2(t)}
              </text>
            </g>
          ))}
          {data.map((d) =>
            d.v === null ? (
              <text
                key={d.hour}
                x={cx(d.hour)}
                y={h - 5}
                textAnchor="middle"
                fill="currentColor"
              >
                ×
              </text>
            ) : kind === "bars" && d.v === 0 ? (
              <circle
                key={d.hour}
                cx={cx(d.hour)}
                cy={h}
                r="2"
                stroke={color2}
                fill="none"
              />
            ) : null,
          )}
          {kind === "bars" &&
            data.map((d) =>
              d.v ? (
                <rect
                  key={d.hour}
                  x={x2(d.hour) + 1.5}
                  width={Math.max(1, x2(1) - 3)}
                  y={y(d.v)}
                  height={h - y(d.v)}
                  rx={2}
                  fill={color2}
                  opacity={hover === d.hour ? 1 : 0.75}
                />
              ) : null,
            )}
          {kind === "line" && (
            <>
              {bandPath && <path d={bandPath} fill={color2} opacity={0.2} />}
              <path d={path} fill="none" stroke={color2} strokeWidth={2} />
              {present.map((d) => (
                <circle
                  key={d.hour}
                  cx={cx(d.hour)}
                  cy={y(d.v)}
                  r={hover === d.hour ? 4 : 2.2}
                  fill={color2}
                />
              ))}
            </>
          )}
          {[0, 3, 6, 9, 12, 15, 18, 21].map((hr) => (
            <text
              key={hr}
              x={x2(hr)}
              y={h + 15}
              textAnchor="start"
              fontSize={9.5}
              fill="var(--text-secondary)"
            >
              {hourLabel(hr)}
            </text>
          ))}
          {hover !== null && (
            <rect
              x={x2(hover)}
              y={0}
              width={x2(1)}
              height={h}
              fill="var(--foreground)"
              opacity={0.06}
            />
          )}
          <rect
            x={0}
            y={0}
            width={w}
            height={h}
            fill="transparent"
            style={{ touchAction: "pan-y" }}
            onPointerMove={(e) => {
              const b = e.currentTarget.getBoundingClientRect();
              setHover(
                Math.min(
                  23,
                  Math.max(0, Math.floor(x2.invert(e.clientX - b.left))),
                ),
              );
            }}
            onPointerDown={(e) => {
              const b = e.currentTarget.getBoundingClientRect();
              setHover(
                Math.min(
                  23,
                  Math.max(0, Math.floor(x2.invert(e.clientX - b.left))),
                ),
              );
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") setHover(null);
            }}
          />
        </g>
      </svg>
      {hd && hover !== null && (
        <div
          className="pointer-events-none absolute z-10 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-1 text-xs tabular-nums shadow-lg"
          style={{
            top: 2,
            left: Math.min(Math.max(4, M.left + x2(hover) + 10), width - 150),
          }}
        >
          <div className="font-medium">{hourLabel(hover)} hour</div>
          <div className="text-[var(--text-secondary)]">
            {hd.v === null ? "No data" : `${fmt2(hd.v)} ${unit}`}
          </div>
          {hd.detail && (
            <div className="text-[var(--text-secondary)]">{hd.detail}</div>
          )}
        </div>
      )}
    </div>
  );
}
function HourlyChart(props) {
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-3">
      <div className="text-xs uppercase tracking-wider text-[var(--text-secondary)]">
        {props.title}
      </div>
      {props.note && (
        <div className="mt-0.5 text-[11px] text-[var(--text-secondary)] opacity-70">
          {props.note}
        </div>
      )}
      <div className="mt-1" style={{ height: H2 }}>
        <ParentSize3 debounceTime={50}>
          {({ width }) =>
            width > 0 ? <Inner width={width} {...props} /> : null
          }
        </ParentSize3>
      </div>
      <details className="text-xs">
        <summary>
          Hourly values · × missing
          {props.kind === "bars" ? " \xB7 \u25CB zero" : ""}
        </summary>
        <table>
          <thead>
            <tr>
              <th>Hour</th>
              <th>{props.percent ? "%" : props.unit}</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {props.data.map((d) => (
              <tr key={d.hour}>
                <td>{hourLabel(d.hour)}</td>
                <td>{d.v == null ? "Missing" : Number(d.v.toFixed(2))}</td>
                <td>{d.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

// demo/patterns.tsx
var PERIODS = [7, 14];
function Patterns({ s }) {
  const [days, setDays] = useState10(14);
  const data = useMemo5(
    () => buildTrendPatterns({ days, now: end, ...s.data }),
    [days, s],
  );
  const readings = useMemo5(
    () => s.data.entries.slice(0, days * 288),
    [days, s],
  );
  const stats = useMemo5(
    () => (readings && readings.length ? calculateStats(readings) : null),
    [readings],
  );
  const agp = useMemo5(
    () => (readings ? computeAGP(readings) : []),
    [readings],
  );
  const tir = useMemo5(() => (readings ? tirByHour(readings) : []), [readings]);
  const hasModes = !!data?.daily.some((d) => d.sleepMinutes !== void 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex items-center gap-1"
          role="group"
          aria-label="Period"
        >
          {PERIODS.map((p) => (
            <button
              key={p}
              onClick={() => setDays(p)}
              aria-pressed={p === days}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${p === days ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--foreground)]"}`}
            >
              {p} days
            </button>
          ))}
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          Glucose and insulin patterns for the same {days} days. After-meal,
          overnight and high and low analysis is in{" "}
          <a
            href="#analysis"
            className="text-[var(--accent)] underline-offset-2 hover:underline"
          >
            Analytics
          </a>
          .
        </p>
      </div>

      {data && (
        <>
          <h2 className="text-sm font-semibold">Glucose</h2>
          {!readings && (
            <div className="flex h-24 items-center justify-center text-[var(--text-secondary)]">
              Loading glucose...
            </div>
          )}
          {readings && !readings.length && (
            <div className="rounded-xl border border-[var(--border)] p-4 text-sm text-[var(--text-secondary)]">
              No glucose readings for this period.
            </div>
          )}
          {readings && readings.length > 0 && (
            <>
              <StatsGrid stats={stats} hours={days * 24} />
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]">
                  <div className="p-3 pb-0">
                    <div className="text-xs uppercase tracking-wider text-[var(--text-secondary)]">
                      Ambulatory glucose profile (AGP)
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-secondary)] opacity-70">
                      Median with the 25th to 75th, and 10th to 90th percentile
                      bands, {readings.length} readings
                    </div>
                  </div>
                  <div className="px-2">
                    <AGPChart slots={agp} height={260} />
                  </div>
                </section>
                <HourlyChart
                  title="Time in range by hour"
                  note="Percent of readings from 70 to 180 mg/dL in each hour"
                  kind="bars"
                  color="var(--glucose-in-range)"
                  unit="in range"
                  max={100}
                  percent
                  data={tir.map((t) => ({
                    hour: t.hour,
                    v: t.pct,
                    detail: `${t.count} readings`,
                  }))}
                />
              </div>
            </>
          )}
          <h2 className="pt-2 text-sm font-semibold">Insulin</h2>
          <p className="text-xs">
            Hourly insulin and carb charts include only days with at least 30
            minutes of basal records in that hour. Event averages use those
            days. Partial hours can undercount events.
          </p>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <HourlyChart
              title="Delivered basal by hour"
              note="Median U/h with the interquartile band (25th to 75th percentile) across days"
              kind="line"
              color="var(--accent)"
              unit="U/h"
              data={data.hourly.map((h) => ({
                hour: h.hour,
                v: h.basalMedian,
                lo: h.basalP25,
                hi: h.basalP75,
                detail:
                  h.basalP25 !== null && h.basalP75 !== null
                    ? `IQR ${h.basalP25.toFixed(2)} to ${h.basalP75.toFixed(2)}`
                    : "",
              }))}
            />
            <HourlyChart
              title="Insulin on board by hour"
              note="Median computed IOB during recorded basal intervals"
              kind="line"
              color="var(--insulin-blue)"
              unit="U"
              data={data.hourly.map(({ hour, covered: c }) => ({
                hour,
                v: c?.iob ?? null,
                detail: c ? c.days + " covered days" : "No coverage",
              }))}
            />
            <HourlyChart
              title="Automatic corrections by hour"
              note="Control-IQ automatic boluses per day"
              kind="bars"
              color="var(--insulin-blue)"
              unit="per day"
              data={data.hourly.map(({ hour, covered: c }) => ({
                hour,
                v: c?.auto ?? null,
                detail: c
                  ? c.days + " covered days \xB7 " + c.units + " U/day"
                  : "No coverage",
              }))}
            />
            <HourlyChart
              title="Meal boluses by hour"
              note="Boluses with carbs entered, per day"
              kind="bars"
              color="var(--glucose-in-range)"
              unit="per day"
              data={data.hourly.map(({ hour, covered: c }) => ({
                hour,
                v: c?.meals ?? null,
                detail: c ? c.days + " covered days" : "No coverage",
              }))}
            />
            <HourlyChart
              title="Carbs by hour"
              note="Grams per day, from pump boluses and logged meals"
              kind="bars"
              color="var(--carb-amber)"
              unit="g per day"
              data={data.hourly.map(({ hour, covered: c }) => ({
                hour,
                v: c?.carbs ?? null,
                detail: c ? c.days + " covered days" : "No coverage",
              }))}
            />
            <HourlyChart
              title="Time suspended by hour"
              note="Minutes per day the pump was suspended"
              kind="bars"
              color="var(--glucose-urgent-low)"
              unit="min per day"
              data={data.hourly.map(({ hour, covered: c }) => ({
                hour,
                v: c?.suspended ?? null,
                detail: c ? c.days + " covered days" : "No coverage",
              }))}
            />
          </div>

          <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]">
            <div className="p-3 text-xs uppercase tracking-wider text-[var(--text-secondary)]">
              Daily totals
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="border-y border-[var(--border)] text-left text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                    {[
                      "Day",
                      "Total U",
                      "Basal U",
                      "Bolus U",
                      "Auto U",
                      "Carbs g",
                      "Meal boluses",
                      "Auto boluses",
                      "Suspended min",
                      ...(hasModes ? ["Sleep min", "Exercise min"] : []),
                      "Site change",
                    ].map((c, i) => (
                      <th
                        key={c}
                        className={`px-3 py-2 font-medium ${i ? "text-right" : ""}`}
                      >
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...data.daily].reverse().map((d) => (
                    <tr
                      key={d.date}
                      className="border-b border-[var(--border)] last:border-0"
                    >
                      <td className="px-3 py-1.5">{fmtDay(d.date)}</td>
                      <td className="px-3 py-1.5 text-right font-medium">
                        {d.totalUnits.toFixed(1)}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        {d.basalUnits.toFixed(1)}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        {d.bolusUnits.toFixed(1)}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        {d.automaticUnits.toFixed(1)}
                      </td>
                      <td className="px-3 py-1.5 text-right">{d.carbsGrams}</td>
                      <td className="px-3 py-1.5 text-right">
                        {d.mealBoluses}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        {d.automaticBoluses}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        {d.suspendMinutes || ""}
                      </td>
                      {hasModes && (
                        <td className="px-3 py-1.5 text-right">
                          {d.sleepMinutes || ""}
                        </td>
                      )}
                      {hasModes && (
                        <td className="px-3 py-1.5 text-right">
                          {d.exerciseMinutes || ""}
                        </td>
                      )}
                      <td className="px-3 py-1.5 text-right">
                        {d.siteChange ? "Yes" : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

// src/components/trends/DayChart.tsx
import {
  useMemo as useMemo6,
  useRef as useRef5,
  useState as useState11,
} from "react";
import { ParentSize as ParentSize4 } from "@visx/responsive";
var M2 = { left: 44, right: 16 };
var LABEL_ROWS2 = 2;
var ROW_H = 11;
var LABEL_ZONE2 = LABEL_ROWS2 * ROW_H + 2;
var MARKER_ZONE2 = 28;
var LANE_H = LABEL_ZONE2 + MARKER_ZONE2;
var EVENT_H = 18;
var GLUCOSE_H = 240;
var BASAL_H = 70;
var IOB_H = 80;
var GAP = 16;
var AXIS_H = 24;
var TOTAL_H =
  LANE_H + EVENT_H + GLUCOSE_H + GAP + BASAL_H + GAP + IOB_H + AXIS_H;
var EVENT_STYLE = {
  site_change: { glyph: "\u25C6", color: "var(--accent)" },
  suspend: { glyph: "\u23F8", color: "var(--glucose-urgent-low)" },
  resume: { glyph: "\u25B6", color: "var(--glucose-in-range)" },
  sensor_start: { glyph: "\u25CF", color: "var(--text-secondary)" },
  sensor_stop: { glyph: "\u25A0", color: "var(--text-secondary)" },
  cartridge: { glyph: "\u25AE", color: "var(--accent)" },
  alarm: { glyph: "!", color: "var(--glucose-urgent-low)" },
  cgm_alert: { glyph: "\u25B2", color: "var(--glucose-high)" },
  fingerstick: { glyph: "\u25C9", color: "var(--glucose-urgent-high)" },
};
function glucoseColor(v) {
  if (v < GLUCOSE_RANGES.URGENT_LOW) return "var(--glucose-urgent-low)";
  if (v < GLUCOSE_RANGES.LOW) return "var(--glucose-low)";
  if (v <= GLUCOSE_RANGES.TARGET_HIGH) return "var(--glucose-in-range)";
  if (v <= GLUCOSE_RANGES.HIGH) return "var(--glucose-high)";
  return "var(--glucose-urgent-high)";
}
function nearest2(rows, ms, at2, maxGapMs) {
  let best = null,
    bestD = Infinity;
  for (const r of rows) {
    const d = Math.abs(at2(r) - ms);
    if (d < bestD) {
      best = r;
      bestD = d;
    }
  }
  return bestD <= maxGapMs ? best : null;
}
function Chart3({ day: day2, width, showControlIq }) {
  const [hover, setHover] = useState11(null);
  const wrap = useRef5(null);
  const inner = Math.max(100, width - M2.left - M2.right);
  const t0 = Date.parse(day2.start);
  const lastForecast = day2.forecast?.length
    ? Date.parse(day2.forecast[day2.forecast.length - 1].t)
    : 0;
  const t1 = Math.max(Date.parse(day2.end), lastForecast);
  const x2 = useMemo6(() => linear(t0, t1, 0, inner), [t0, t1, inner]);
  const yTop = LANE_H + EVENT_H;
  const gMax = Math.max(
    250,
    ...(showControlIq
      ? (day2.controlIq ?? []).map((c) => c.predictedMgdl)
      : []),
    ...day2.glucose.map((g) => g.mgdl),
    ...(day2.forecast ?? []).map((f) => f.high),
  );
  const yG = linear(40, Math.ceil(gMax / 50) * 50, GLUCOSE_H, 0);
  const basalTop2 = yTop + GLUCOSE_H + GAP;
  const bMax = Math.max(1.5, ...day2.basal.map((b) => b.rate)) * 1.15;
  const yB = linear(0, bMax, BASAL_H, 0);
  const iobTop = basalTop2 + BASAL_H + GAP;
  const iMax =
    Math.max(
      1,
      ...day2.iob.map((p) => p.units),
      ...day2.pumpIob.map((p) => p.units),
    ) * 1.15;
  const yI = linear(0, iMax, IOB_H, 0);
  const gTimes = useMemo6(
    () => day2.glucose.map((g) => ({ ms: Date.parse(g.t), v: g.mgdl })),
    [day2.glucose],
  );
  const iobTimes = useMemo6(() => {
    const spans2 = day2.basal.map((b) => [
      Date.parse(b.start),
      Date.parse(b.end),
    ]);
    return day2.iob
      .map((p) => ({ ms: Date.parse(p.t), v: p.units }))
      .filter((p) => spans2.some(([a, b]) => p.ms >= a && p.ms < b));
  }, [day2]);
  const pumpTimes = useMemo6(
    () => day2.pumpIob.map((p) => ({ ms: Date.parse(p.t), v: p.units })),
    [day2.pumpIob],
  );
  const fTimes = useMemo6(
    () => (day2.forecast ?? []).map((f) => ({ ms: Date.parse(f.t), ...f })),
    [day2.forecast],
  );
  const labels = useMemo6(() => {
    const merged = mergeMarkers(
      day2.boluses.map((b) => ({
        id: b.t + b.kind,
        ms: Date.parse(b.t),
        units: b.units,
        carbs: b.carbs,
      })),
      day2.loggedCarbs.map((c) => ({
        id: "logged" + c.t,
        ms: Date.parse(c.t),
        grams: c.grams,
      })),
    );
    const items = merged
      .map((m) => ({
        id: m.id,
        x: x2(m.ms),
        text: markerText(m.units, m.carbs),
        units: m.units,
        carbs: m.carbs,
      }))
      .filter((it) => it.text);
    return placeLabels(items, { minX: 0, maxX: inner, maxRows: LABEL_ROWS2 });
  }, [day2.boluses, day2.loggedCarbs, x2, inner]);
  const eventLabels = useMemo6(
    () =>
      placeLabels(
        day2.events
          .filter(
            (e) => e.type === "site_change" || e.type.startsWith("sensor"),
          )
          .map((e, i) => ({
            id: String(i),
            x: x2(Date.parse(e.t)) + 7 + labelWidth(e.label) / 2,
            text: e.label,
          })),
        { minX: 0, maxX: inner, maxRows: 1, gap: 6 },
      ),
    [day2.events, x2, inner],
  );
  const maxUnits = Math.max(1, ...day2.boluses.map((b) => b.units));
  const ticks = [];
  for (let t = t0; t <= t1 + 1; t += (width < 530 ? 6 : 3) * 36e5)
    ticks.push(t);
  const line = (rows, y) =>
    rows
      .map(
        (r, i) =>
          `${i && r.ms - rows[i - 1].ms <= 45e4 ? "L" : "M"}${x2(r.ms).toFixed(1)},${y(r.v).toFixed(1)}`,
      )
      .join("");
  const onMove = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    setHover(Math.min(t1, Math.max(t0, x2.invert(px))));
  };
  let tip = null;
  if (hover !== null) {
    const g = nearest2(gTimes, hover, (r) => r.ms, 8 * 6e4);
    const f = nearest2(fTimes, hover, (r) => r.ms, 4 * 6e4);
    const seg = day2.basal.find(
      (b) => hover >= Date.parse(b.start) && hover < Date.parse(b.end),
    );
    const iob = nearest2(iobTimes, hover, (r) => r.ms, 6 * 6e4);
    const cq = showControlIq
      ? nearest2(
          (day2.controlIq ?? []).map((c) => ({
            ms: Date.parse(c.t),
            v: c.predictedMgdl,
          })),
          hover,
          (r) => r.ms,
          8 * 6e4,
        )
      : null;
    const pump = nearest2(pumpTimes, hover, (r) => r.ms, 8 * 6e4);
    const near = day2.boluses.filter(
      (b) => Math.abs(Date.parse(b.t) - hover) <= 6 * 6e4,
    );
    const rows = [];
    if (g) rows.push(["Glucose", `${g.v} mg/dL`, glucoseColor(g.v)]);
    if (f)
      rows.push([
        "Forecast",
        `${Math.round(f.mgdl)} (${Math.round(f.low)}\u2013${Math.round(f.high)})`,
        "var(--text-secondary)",
      ]);
    if (seg)
      rows.push([
        "Basal",
        `${seg.rate.toFixed(2)} U/h${seg.reason ? ` \xB7 ${seg.reason}` : ""}`,
        "var(--accent)",
      ]);
    if (iob) rows.push(["IOB", `${iob.v.toFixed(2)} U`, "var(--insulin-blue)"]);
    if (cq)
      rows.push([
        "Control-IQ predicted",
        `${Math.round(cq.v)} mg/dL`,
        "var(--glucose-high)",
      ]);
    if (pump)
      rows.push(["Pump IOB", `${pump.v.toFixed(2)} U`, "var(--insulin-blue)"]);
    for (const b of near) {
      rows.push([
        `${b.kind[0].toUpperCase()}${b.kind.slice(1)} bolus`,
        markerText(b.units, b.carbs) + (b.bg ? ` \xB7 BG ${b.bg}` : ""),
        "var(--insulin-blue)",
      ]);
    }
    tip = { left: M2.left + x2(hover), rows };
  }
  return (
    <div ref={wrap} className="relative" style={{ width, height: TOTAL_H }}>
      <svg
        className="cs-plot"
        viewBox={`0 0 ${width} ${TOTAL_H}`}
        width={width}
        height={TOTAL_H}
        role="img"
        aria-label="Day chart: glucose, basal, insulin on board and boluses"
      >
        <g transform={`translate(${M2.left},0)`}>
          {/* Bolus and carb markers with non-overlapping labels */}
          {day2.boluses.map((b) => {
            const h = Math.max(4, (b.units / maxUnits) * (MARKER_ZONE2 - 4));
            return (
              <rect
                key={b.t + b.kind}
                x={x2(Date.parse(b.t)) - 3}
                y={LANE_H - h}
                width={6}
                height={h}
                rx={2}
                fill="var(--insulin-blue)"
                opacity={b.kind === "automatic" ? 0.45 : 0.9}
              />
            );
          })}
          {[
            ...day2.boluses.filter((b) => b.carbs),
            ...day2.loggedCarbs.map((c) => ({ t: c.t, carbs: c.grams })),
          ].map((c) => {
            const r = Math.max(4, Math.min(10, Math.sqrt(c.carbs ?? 0) * 1.6));
            return (
              <circle
                key={"c" + c.t}
                cx={x2(Date.parse(c.t))}
                cy={LANE_H - 7}
                r={r}
                fill="var(--carb-amber)"
                opacity={0.65}
              />
            );
          })}
          {labels.placed.map((l) => (
            <text
              key={l.id}
              x={(l.left + l.right) / 2}
              y={LABEL_ZONE2 - 2 - l.row * ROW_H}
              textAnchor="middle"
              fontSize={9.5}
              fontFamily="var(--font-geist-mono)"
              fill={
                l.units !== void 0 ? "var(--insulin-blue)" : "var(--carb-amber)"
              }
            >
              {l.text}
            </text>
          ))}
          <line
            x1={0}
            x2={inner}
            y1={LANE_H}
            y2={LANE_H}
            stroke="var(--border)"
            strokeWidth={0.5}
          />

          {/* Sleep and exercise bands behind every panel */}
          {(day2.modes ?? []).map((m) => {
            const a = Math.max(t0, Date.parse(m.start)),
              b = Math.min(
                t1,
                m.end ? Date.parse(m.end) : Date.parse(day2.end),
              );
            if (!(b > a)) return null;
            return (
              <rect
                key={m.kind + m.start}
                x={x2(a)}
                y={yTop}
                width={x2(b) - x2(a)}
                height={iobTop + IOB_H - yTop}
                fill={m.kind === "sleep" ? "#6366f1" : "#f59e0b"}
                opacity={m.kind === "sleep" ? 0.1 : 0.14}
              >
                <title>
                  {m.kind === "sleep" ? "Sleep mode" : "Exercise mode"}
                </title>
              </rect>
            );
          })}

          {/* Events */}
          {day2.events.map((e, i) => {
            const st = EVENT_STYLE[e.type];
            const ex = x2(Date.parse(e.t));
            return (
              <g key={i}>
                <line
                  x1={ex}
                  x2={ex}
                  y1={LANE_H + EVENT_H - 2}
                  y2={iobTop + IOB_H}
                  stroke={st.color}
                  strokeWidth={1}
                  strokeDasharray="2 3"
                  opacity={0.5}
                />
                <text
                  x={ex}
                  y={LANE_H + 12}
                  textAnchor="middle"
                  fontSize={10}
                  fill={st.color}
                >
                  {st.glyph}
                  <title>{`${fmtTime(Date.parse(e.t))} ${e.label}`}</title>
                </text>
              </g>
            );
          })}
          {eventLabels.placed.map((l) => (
            <text
              key={"el" + l.id}
              x={l.left}
              y={LANE_H + 12}
              fontSize={9}
              fill="var(--text-secondary)"
            >
              {l.text}
            </text>
          ))}

          {/* Glucose */}
          <g transform={`translate(0,${yTop})`}>
            <rect
              x={0}
              width={inner}
              y={yG(GLUCOSE_RANGES.TARGET_HIGH)}
              height={yG(GLUCOSE_RANGES.LOW) - yG(GLUCOSE_RANGES.TARGET_HIGH)}
              fill="var(--range-band)"
            />
            {[70, 100, 150, 180, 250, 300]
              .filter((v) => v < yG.invert(0))
              .map((v) => (
                <g key={v}>
                  <line
                    x1={0}
                    x2={inner}
                    y1={yG(v)}
                    y2={yG(v)}
                    stroke="var(--grid-line)"
                    strokeWidth={0.5}
                  />
                  <text
                    x={-6}
                    y={yG(v) + 3}
                    textAnchor="end"
                    fontSize={9}
                    fill="var(--text-secondary)"
                  >
                    {v}
                  </text>
                </g>
              ))}
            {fTimes.length > 0 && (
              <>
                {runs(fTimes, (r) => r.ms, 45e4).map((fTimes2) => (
                  <path
                    key={fTimes2[0].ms}
                    d={`${fTimes2.map((f, i) => `${i ? "L" : "M"}${x2(f.ms)},${yG(f.high)}`).join("")}${[
                      ...fTimes2,
                    ]
                      .reverse()
                      .map((f) => `L${x2(f.ms)},${yG(f.low)}`)
                      .join("")}Z`}
                    fill="var(--accent)"
                    opacity={0.18}
                  />
                ))}
                <path
                  d={line(
                    fTimes.map((f) => ({ ms: f.ms, v: f.mgdl })),
                    yG,
                  )}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />
              </>
            )}
            {showControlIq &&
              (day2.controlIq ?? []).map((c) => (
                <circle
                  key={c.t}
                  cx={x2(Date.parse(c.t))}
                  cy={yG(c.predictedMgdl)}
                  r={2}
                  fill="none"
                  stroke="var(--glucose-high)"
                  strokeWidth={1}
                >
                  <title>{`Control-IQ predicted ${c.predictedMgdl} mg/dL`}</title>
                </circle>
              ))}
            <path
              d={line(gTimes, yG)}
              fill="none"
              stroke="var(--text-secondary)"
              strokeWidth={1}
              opacity={0.5}
            />
            {gTimes.map((g) => (
              <circle
                key={g.ms}
                cx={x2(g.ms)}
                cy={yG(g.v)}
                r={2.1}
                fill={glucoseColor(g.v)}
              />
            ))}
            <text x={4} y={10} fontSize={10} fill="var(--text-secondary)">
              Glucose mg/dL
            </text>
          </g>

          {/* Delivered basal step band */}
          <g transform={`translate(0,${basalTop2})`}>
            <line
              x1={0}
              x2={inner}
              y1={BASAL_H}
              y2={BASAL_H}
              stroke="var(--border)"
              strokeWidth={0.5}
            />
            {day2.basal.map((b) => {
              const bx = x2(Date.parse(b.start)),
                bw = Math.max(0.5, x2(Date.parse(b.end)) - bx);
              return b.reason === "Suspended" ? (
                <rect
                  key={b.start}
                  x={bx}
                  y={0}
                  width={bw}
                  height={BASAL_H}
                  fill="var(--glucose-urgent-low)"
                  opacity={0.18}
                />
              ) : (
                <rect
                  key={b.start}
                  x={bx}
                  y={yB(b.rate)}
                  width={bw}
                  height={BASAL_H - yB(b.rate)}
                  fill="var(--accent)"
                  opacity={0.55}
                />
              );
            })}
            <text
              x={-6}
              y={8}
              textAnchor="end"
              fontSize={9}
              fill="var(--text-secondary)"
            >
              {bMax.toFixed(1)}
            </text>
            <text
              x={-6}
              y={BASAL_H}
              textAnchor="end"
              fontSize={9}
              fill="var(--text-secondary)"
            >
              0
            </text>
            <text x={4} y={10} fontSize={10} fill="var(--text-secondary)">
              Delivered basal U/h
            </text>
          </g>

          {/* IOB: computed line plus pump-reported points */}
          <g transform={`translate(0,${iobTop})`}>
            <line
              x1={0}
              x2={inner}
              y1={IOB_H}
              y2={IOB_H}
              stroke="var(--border)"
              strokeWidth={0.5}
            />
            {runs(iobTimes, (r) => r.ms, 45e4).map((iobTimes2) => (
              <path
                key={iobTimes2[0].ms}
                d={`${line(iobTimes2, yI)}L${x2(iobTimes2[iobTimes2.length - 1]?.ms ?? t0)},${IOB_H}L${x2(iobTimes2[0]?.ms ?? t0)},${IOB_H}Z`}
                fill="var(--insulin-blue)"
                opacity={0.12}
              />
            ))}
            <path
              d={line(iobTimes, yI)}
              fill="none"
              stroke="var(--insulin-blue)"
              strokeWidth={1.5}
            />
            {pumpTimes.map((p) => (
              <circle
                key={p.ms}
                cx={x2(p.ms)}
                cy={yI(p.v)}
                r={1.8}
                fill="none"
                stroke="var(--insulin-blue)"
                strokeWidth={1}
              />
            ))}
            <text
              x={-6}
              y={8}
              textAnchor="end"
              fontSize={9}
              fill="var(--text-secondary)"
            >
              {iMax.toFixed(1)}
            </text>
            <text
              x={-6}
              y={IOB_H}
              textAnchor="end"
              fontSize={9}
              fill="var(--text-secondary)"
            >
              0
            </text>
            <text x={4} y={10} fontSize={10} fill="var(--text-secondary)">
              IOB U · line where basal recorded, dots pump-reported
            </text>
          </g>

          {/* Time axis */}
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={x2(t)}
                x2={x2(t)}
                y1={yTop}
                y2={iobTop + IOB_H}
                stroke="var(--grid-line)"
                strokeWidth={0.5}
                opacity={0.6}
              />
              <text
                x={x2(t)}
                y={iobTop + IOB_H + 15}
                textAnchor="middle"
                fontSize={10}
                fill="var(--text-secondary)"
              >
                {fmtHourTick(t)}
              </text>
            </g>
          ))}

          {/* Crosshair */}
          {hover !== null && (
            <line
              x1={x2(hover)}
              x2={x2(hover)}
              y1={LANE_H}
              y2={iobTop + IOB_H}
              stroke="var(--foreground)"
              strokeWidth={1}
              opacity={0.6}
            />
          )}
          <rect
            x={0}
            y={yTop}
            width={inner}
            height={iobTop + IOB_H - yTop}
            fill="transparent"
            style={{ touchAction: "pan-y", cursor: "crosshair" }}
            onPointerMove={onMove}
            onPointerDown={onMove}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") setHover(null);
            }}
          />
        </g>
      </svg>
      {tip && hover !== null && (
        <div
          className="pointer-events-none absolute z-10 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs shadow-lg"
          style={{
            top: yTop + 4,
            left: Math.min(Math.max(4, tip.left + 10), width - 190),
          }}
        >
          <div className="mb-1 font-medium tabular-nums">{fmtTime(hover)}</div>
          {tip.rows.map(([k, v, c]) => (
            <div key={k} className="flex justify-between gap-3 tabular-nums">
              <span className="text-[var(--text-secondary)]">{k}</span>
              <span style={{ color: c }}>{v}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
function DayChart({ day: day2, showControlIq = false }) {
  return (
    <div style={{ height: TOTAL_H }}>
      <ParentSize4 debounceTime={50}>
        {({ width }) =>
          width > 0 ? (
            <Chart3 day={day2} width={width} showControlIq={showControlIq} />
          ) : null
        }
      </ParentSize4>
    </div>
  );
}

// src/components/trends/DayReport.tsx
function DayReport({ day: day2 }) {
  const s = day2.summary;
  return (
    <section>
      <div className="metrics">
        <div>
          In range · 70–180
          <strong>
            {s.inRangePct == null ? "\u2014" : s.inRangePct + "%"}
          </strong>
        </div>
        <div>
          Mean glucose<strong>{s.meanMgdl ?? "\u2014"} mg/dL</strong>
        </div>
        <div>
          Readings<strong>{s.readings}</strong>
        </div>
        <div>
          Logged carbs
          <strong>
            {day2.boluses.length || day2.loggedCarbs.length
              ? s.carbsGrams + " g"
              : "\u2014"}
          </strong>
        </div>
      </div>
      <p>Glucose in mg/dL · Eastern time · Range uses recorded readings only</p>
      <div style={{ overflowX: "auto" }}>
        <div style={{ minWidth: 275 }}>
          <DayChart day={day2} />
        </div>
      </div>
      <p>
        Hover or touch to inspect. IOB is estimated insulin on board. Missing
        records can leave gaps.
      </p>
    </section>
  );
}

// demo/website.tsx
var TIME_RANGES = [
  { label: "3h", hours: 3 },
  { label: "6h", hours: 6 },
  { label: "12h", hours: 12 },
  { label: "24h", hours: 24 },
  { label: "7d", hours: 168 },
];
var pill = (active) =>
  "rounded-full px-3 py-1.5 text-xs font-medium " +
  (active
    ? "bg-[var(--accent)] text-white"
    : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]");
function Dashboard({ s }) {
  const [selectedRange, handleRangeChange] = useState12(1);
  const [shown, toggle] = useState12(["ensemble"]);
  const [horizon, setHorizon] = useState12(30);
  const hours = TIME_RANGES[selectedRange].hours;
  const readings = useMemo7(
    () => s.data.entries.slice(0, hours * 12),
    [hours, s],
  );
  const reading = readings[0];
  const events = s.data.treatments.filter((t) => t.mills >= end - hours * 36e5);
  const paths = historyPaths(s.rows.at(-1), horizon).paths;
  const forecasts = paths.map(({ model, points }, i) => ({
    key: model,
    color: ["#b0bec5", "#ffb74d", "#809fff", "#36cced", "#c6aaff"][i],
    dash: modelStyle(model).dash,
    points: points.map(({ t, v }) => ({
      timestamp: t,
      sgv: v,
      confidence: { low: v, high: v },
    })),
  }));
  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-4">
      <div className="flex flex-col items-center gap-1 py-4">
        <div
          className={
            "flex items-baseline gap-3 " + glucoseColorClass(reading.sgv)
          }
        >
          <span className="text-7xl font-medium tabular-nums tracking-tight">
            {reading.sgv}
          </span>
          <span className="text-4xl">{TREND_ARROWS[reading.direction]}</span>
        </div>
        <span className="text-sm">
          {reading.sgv < 70
            ? "Low"
            : reading.sgv > 180
              ? "Above range"
              : "In range"}{" "}
          · {TREND_LABELS[reading.direction]}
        </span>
        <span className="text-xs text-[var(--text-secondary)]">
          mg/dL · Jun 14 at {fmtTime(reading.date)} ET · Simulated
        </span>
      </div>
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] overflow-hidden">
        <div className="p-3 pb-0 space-y-2">
          {/* Time range row */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              {TIME_RANGES.map((range, idx) => (
                <button
                  key={range.label}
                  onClick={() => handleRangeChange(idx)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${idx === selectedRange ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--bg-elevated)]"}`}
                >
                  {range.label}
                </button>
              ))}
            </div>
            <div className="hidden sm:flex items-center gap-3 text-[10px] text-[var(--text-secondary)]">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-[var(--insulin-blue)]" />
                Bolus
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[var(--carb-amber)]" />
                Carbs
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-[var(--insulin-blue)] opacity-30" />
                Basal
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label>
              Forecast{" "}
              <select
                className="rounded-lg p-2"
                value={horizon}
                onChange={(e) => setHorizon(Number(e.target.value))}
              >
                {[15, 30, 60, 120, 180].map((n) => (
                  <option value={n} key={n}>
                    +{n} min
                  </option>
                ))}
              </select>
            </label>
            {forecasts.map(({ key, color: color2 }) => (
              <button
                key={key}
                className="rounded-full px-2 py-1 border"
                style={{
                  color: shown.includes(key) ? color2 : "var(--text-secondary)",
                  borderColor: shown.includes(key) ? color2 : "var(--border)",
                }}
                aria-pressed={shown.includes(key)}
                onClick={() =>
                  toggle(
                    shown.includes(key)
                      ? shown.filter((k) => k !== key)
                      : [...shown, key],
                  )
                }
              >
                {modelStyle(key).label}
              </button>
            ))}
          </div>
        </div>
        <div className="px-2">
          <GlucoseChart2
            readings={readings}
            height={440}
            boluses={events.filter((t) => t.insulin)}
            carbs={events.filter((t) => t.carbs)}
            basals={events.filter((t) => t.eventType === "Temp Basal")}
            forecasts={forecasts.filter((f) => shown.includes(f.key))}
          />
        </div>
        <p className="px-4 pb-3 text-xs text-[var(--text-secondary)]">
          Eastern time · Illustrative forecasts ·{" "}
          <a className="underline" href="#intelligence/models/history">
            Compare historical performance
          </a>
        </p>
      </div>
      <StatsGrid stats={calculateStats(readings)} hours={hours} />
      <div className="rounded-2xl bg-[var(--bg-surface)] p-4">
        <a className="font-semibold" href="#meals">
          Recent meals →
        </a>
        {events
          .filter((t) => t.carbs)
          .slice(0, 4)
          .map((t) => (
            <div className="text-sm mt-2" key={t.mills}>
              {fmtTime(t.mills)} · {t.carbs} g
            </div>
          ))}
        {!events.some((t) => t.carbs) && (
          <p className="text-sm">No meals in this window.</p>
        )}
      </div>
      <details className="rounded-2xl bg-[var(--bg-surface)] p-4">
        <summary>Glucose readings · {readings.length}</summary>
        <div className="max-h-64 overflow-auto">
          {readings.map((r) => (
            <div
              key={r.date}
              className="flex justify-between text-sm p-2 border-b border-[var(--border)]"
            >
              <span>
                {fmtDay(localDate(r.date))} · {fmtTime(r.date)}
              </span>
              <span className={glucoseColorClass(r.sgv)}>
                {r.sgv} mg/dL {TREND_ARROWS[r.direction]}
              </span>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}
function Trends({ s, date: date2, choose }) {
  const [patterns, setPatterns] = useState12(false);
  const [late, setLate] = useState12(false);
  const idx = dates.indexOf(date2);
  const change = (n) => {
    choose(dates[n]);
    location.hash = "day?date=" + dates[n];
  };
  return (
    <div className="max-w-6xl mx-auto space-y-5 px-4 py-6">
      <div className="inline-flex rounded-full border border-[var(--border)] p-0.5">
        {["Day", "Patterns"].map((t, i) => (
          <button
            key={t}
            aria-pressed={patterns === !!i}
            onClick={() => setPatterns(!!i)}
            className={pill(patterns === !!i)}
          >
            {t}
          </button>
        ))}
      </div>
      {patterns ? (
        <Patterns s={s} />
      ) : (
        <>
          <div className="flex flex-wrap gap-2 items-center text-sm">
            <button
              aria-label="Previous day"
              className={pill(false)}
              disabled={!idx}
              onClick={() => change(idx - 1)}
            >
              ←
            </button>
            <input
              type="date"
              className="rounded-lg p-2 bg-[var(--bg-elevated)] [color-scheme:dark]"
              aria-label="Review date"
              value={date2}
              min={dates[0]}
              max={dates[13]}
              onChange={(e) => {
                if (dates.includes(e.target.value))
                  change(dates.indexOf(e.target.value));
              }}
            />
            <button
              aria-label="Next day"
              className={pill(false)}
              disabled={idx === 13}
              onClick={() => change(idx + 1)}
            >
              →
            </button>
            <button className={pill(!late)} onClick={() => setLate(false)}>
              Midnight
            </button>
            <button className={pill(late)} onClick={() => setLate(true)}>
              6 AM
            </button>
          </div>
          <div className="dayview">
            <DayReport
              day={buildTrendDay({
                date: date2,
                dayStartHour: late ? 6 : 0,
                now: end - step,
                readings: s.data.entries,
                treatments: s.data.treatments,
                profile: s.data.profile,
                forecast: null,
                forecastUnavailableReason: "Demo",
                pumpIob: [],
              })}
            />
          </div>
        </>
      )}
    </div>
  );
}
var SEVERITY_STYLES = {
  positive: {
    bg: "bg-emerald-500/5",
    border: "border-emerald-500/15",
    icon: "\u2713",
    text: "text-emerald-400",
  },
  low: {
    bg: "bg-[var(--bg-elevated)]",
    border: "border-[var(--border)]",
    icon: "\u25CB",
    text: "text-[var(--text-secondary)]",
  },
  moderate: {
    bg: "bg-amber-500/5",
    border: "border-amber-500/15",
    icon: "\u25D0",
    text: "text-amber-400",
  },
  high: {
    bg: "bg-red-500/5",
    border: "border-red-500/15",
    icon: "\u25CF",
    text: "text-red-400",
  },
};
function PatternsView({ patterns }) {
  const order = ["high", "moderate", "low", "positive"];
  const sorted = [...patterns].sort(
    (a, b) => order.indexOf(a.severity) - order.indexOf(b.severity),
  );
  return (
    <div className="space-y-3">
      {sorted.map((p) => {
        const style = SEVERITY_STYLES[p.severity];
        return (
          <div
            key={p.id}
            className={`rounded-2xl ${style.bg} border ${style.border} p-4`}
          >
            <div className="flex items-start gap-3">
              <span className={`text-lg ${style.text} mt-0.5`}>
                {style.icon}
              </span>
              <div className="flex-1">
                <div className="font-medium mb-1">{p.title}</div>
                <div className="text-sm text-[var(--text-secondary)] leading-relaxed mb-2">
                  {p.description}
                </div>
                <div className="text-sm text-[var(--foreground)] opacity-80">
                  💬 {p.suggestion}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
function MiniStat({ label: label3, value, unit }) {
  return (
    <div className="text-center">
      <div className="text-[10px] text-[var(--text-secondary)] uppercase tracking-wider">
        {label3}
      </div>
      <div className="flex items-baseline justify-center gap-0.5">
        <span className="text-lg font-semibold tabular-nums">{value}</span>
        {unit && (
          <span className="text-[10px] text-[var(--text-secondary)]">
            {unit}
          </span>
        )}
      </div>
    </div>
  );
}
function Insights({ s }) {
  const [activeTab, setActiveTab] = useState12("report");
  const [days, setDays] = useState12(7);
  const [question, ask] = useState12(null);
  const readings = s.data.entries.slice(0, days * 288);
  const stats = calculateStats(readings);
  const percent2 = (n) => Math.round((1e3 * n) / readings.length) / 10;
  const low = readings.filter((r) => r.sgv < 70).length;
  const high = readings.filter((r) => r.sgv > 180).length;
  const tir = percent2(readings.length - low - high);
  const meals = s.meals.filter(([t]) => t >= end - days * day);
  const patterns = [
    {
      id: "range",
      severity: "positive",
      title: "Time in range",
      description:
        tir +
        "% of " +
        readings.length.toLocaleString() +
        " readings were between 70 and 180 mg/dL.",
      suggestion: "Explore the hourly distribution in Trends.",
    },
    {
      id: "outside",
      severity: "low",
      title: "Outside the range",
      description:
        low +
        " readings were below 70 mg/dL and " +
        high +
        " were above 180 mg/dL.",
      suggestion:
        "Consecutive readings can belong to one episode. Review Highs & Lows in Analysis.",
    },
    {
      id: "meals",
      severity: "low",
      title: "Meal history",
      description:
        meals.length +
        " meals were recorded with " +
        meals.reduce((n, m) => n + m[2], 0) +
        " g of carbohydrates across " +
        days +
        " days.",
      suggestion: "Open a meal to inspect the glucose trace.",
    },
  ];
  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <div
          className="flex flex-wrap gap-1"
          role="group"
          aria-label="Insights view"
        >
          {[
            { key: "report", label: "Weekly Report" },
            { key: "patterns", label: "Patterns" },
            { key: "ask", label: "Ask ClearSugar" },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              aria-pressed={activeTab === tab.key}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeTab === tab.key ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--bg-elevated)]"}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div>
          {[7, 14].map((n) => (
            <button
              className={pill(days === n)}
              key={n}
              onClick={() => setDays(n)}
            >
              {n} days
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-[var(--text-secondary)]">
        Simulated AI Insights · Calculated locally from fictional records · No
        AI service connected
      </p>
      {activeTab === "report" ? (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="text-xs uppercase tracking-wider text-[var(--text-secondary)]">
                  AI {days === 7 ? "Weekly" : "14-Day"} Report
                </div>
                <div className="text-xs mt-1">Jun {15 - days} – 14, 2025</div>
              </div>
              <div>
                <span className="text-3xl font-semibold tabular-nums text-[var(--glucose-in-range)]">
                  {tir}%
                </span>{" "}
                TIR
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <MiniStat label="Mean" value={stats.mean} unit="mg/dL" />
              <MiniStat label="GMI" value={stats.gmi} unit="%" />
              <MiniStat label="Lows" value={percent2(low) + "%"} />
              <MiniStat label="Highs" value={percent2(high) + "%"} />
            </div>
          </div>
          <div className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-3">
            <h2 className="text-lg font-semibold">Glucose overview</h2>
            <p>
              {patterns[0].description} Glucose ranged from {stats.min} to{" "}
              {stats.max} mg/dL. {patterns[1].description}
            </p>
            <h2 className="text-lg font-semibold">Meal history</h2>
            <p>{patterns[2].description}</p>
            <a
              className="underline text-sm"
              href="#intelligence/patterns/timeline"
            >
              Explore meals and activity on the timeline →
            </a>
          </div>
        </div>
      ) : activeTab === "patterns" ? (
        <PatternsView patterns={patterns} />
      ) : (
        <div className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-4">
          <h2 className="font-semibold">Ask ClearSugar</h2>
          {[
            "How much time was in range?",
            "How often were readings high or low?",
            "How many meals were logged?",
          ].map((q, n) => (
            <button
              key={q}
              className="block rounded-xl bg-[var(--bg-elevated)] p-3 text-left text-sm"
              onClick={() => ask(n)}
            >
              {q}
            </button>
          ))}
          {question !== null && (
            <p role="status">{patterns[question].description}</p>
          )}
        </div>
      )}
    </div>
  );
}
function Meals({ s }) {
  const [first, from] = useState12(dates[7]);
  const [last, through] = useState12(dates[13]);
  const [unmatched, filter] = useState12(false);
  const [selected, select] = useState12();
  const dialog = useRef6(null);
  useEffect6(() => {
    if (selected != null) dialog.current?.showModal();
  }, [selected]);
  const rows = s.meals
    .map(([t, , grams], i) => ({
      t,
      grams,
      matched: i % 8 !== 0,
      title:
        localHour(t) < 10
          ? ["Oatmeal and berries", "Eggs and toast"][i % 2]
          : localHour(t) < 14
            ? ["Turkey sandwich", "Chicken wrap"][i % 2]
            : localHour(t) < 17
              ? "Fruit and yogurt"
              : ["Rice and vegetables", "Pasta and salad"][i % 2],
    }))
    .reverse();
  const list = rows.filter(
    (r) =>
      localDate(r.t) >= first &&
      localDate(r.t) <= last &&
      (!unmatched || !r.matched),
  );
  const meal = rows.find((r) => r.t === selected);
  return (
    <div className="shell">
      <div className="page">
        <div className="heading">
          <div>
            <h1>Meals</h1>
            <p>Meal history and pump entries · Synthetic demo</p>
          </div>
        </div>
        <section className="filters">
          <div className="dates">
            <label>
              From
              <input
                type="date"
                min={dates[0]}
                max={last}
                value={first}
                onChange={(e) => {
                  if (dates.includes(e.target.value) && e.target.value <= last)
                    from(e.target.value);
                }}
              />
            </label>
            <label>
              Through
              <input
                type="date"
                min={first}
                max={dates[13]}
                value={last}
                onChange={(e) => {
                  if (dates.includes(e.target.value) && e.target.value >= first)
                    through(e.target.value);
                }}
              />
            </label>
          </div>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={unmatched}
              onChange={(e) => filter(e.target.checked)}
            />
            Unmatched only
          </label>
        </section>
        <div className="results">
          <span>{list.length} entries</span>
          <span>Eastern time · Matching status simulated</span>
        </div>
        {!list.length && (
          <p className="message">No meals match these filters.</p>
        )}
        {Array.from(new Set(list.map((r) => localDate(r.t))), (d) => (
          <section className="day" key={d}>
            <h2>{fmtDay(d)}</h2>
            <ul className="list">
              {list
                .filter((r) => localDate(r.t) === d)
                .map((r) => (
                  <li key={r.t}>
                    <button className="row" onClick={() => select(r.t)}>
                      <span className="thumbnail" aria-hidden="true">
                        <svg
                          viewBox="0 0 48 48"
                          width="42"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <circle cx="24" cy="24" r="13" />
                          <circle cx="24" cy="24" r="9" />
                          <path d="M5 10v28M2 10v9h6v-9M43 38V10q-5 4-3 16h3" />
                        </svg>
                      </span>
                      <span className="description">
                        <span className="time">{fmtTime(r.t)}</span>
                        <strong>{r.title}</strong>
                      </span>
                      <span className="rowCarbs">
                        <strong>{r.grams} g</strong>
                        <span>Logged carbs</span>
                      </span>
                      <span className="rowMatch">
                        <span
                          className="match"
                          data-state={r.matched ? "auto" : "none"}
                        >
                          {r.matched ? "Auto-matched" : "Unmatched"}
                        </span>
                        {r.matched && (
                          <span className="treatment">
                            Pump entry · {fmtTime(r.t)}
                          </span>
                        )}
                      </span>
                      <span className="chevron">›</span>
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        ))}
        {meal && (
          <dialog
            className="dialog"
            aria-label="Meal details"
            ref={dialog}
            onClose={() => select(void 0)}
          >
            <div className="detailHeader">
              <div>
                <p>
                  {fmtDay(localDate(meal.t))} · {fmtTime(meal.t)}
                </p>
                <h2>{meal.title}</h2>
              </div>
              <button onClick={() => dialog.current?.close()}>Close</button>
            </div>
            <div className="detailBody">
              <div className="panel">
                <h3>{meal.grams} g logged carbs</h3>
                <p>
                  {meal.matched
                    ? "Auto-matched to simulated pump entry"
                    : "No match selected"}{" "}
                  · Read only
                </p>
              </div>
              <div className="panel">
                <h3>Glucose around this meal</h3>
                <p>mg/dL · 1 hour before to 3 hours after · Eastern time</p>
                <MealGlucose s={s} t={meal.t} />
                <a
                  className="underline"
                  href={"#intelligence/replay?at=" + meal.t}
                >
                  Replay at meal time →
                </a>
              </div>
            </div>
          </dialog>
        )}
      </div>
    </div>
  );
}
function MealGlucose({ s, t }) {
  const MINUTE2 = 6e4,
    title = useId3(),
    row = { at: t };
  const points = s.data.entries
    .filter((r) => r.date >= t - 36e5 && r.date <= t + 108e5)
    .reverse()
    .map((r) => ({ at: r.date, glucose: r.sgv }));
  const min = Math.min(
    60,
    Math.floor(Math.min(...points.map((point) => point.glucose)) / 20) * 20,
  );
  const max = Math.max(
    200,
    Math.ceil(Math.max(...points.map((point) => point.glucose)) / 20) * 20,
  );
  const x2 = (at2) => 36 + (((at2 - row.at) / MINUTE2 + 60) / 240) * 304;
  const y = (glucose) => 112 - ((glucose - min) / (max - min)) * 94;
  const path = points
    .map((point, index) => {
      const command =
        index === 0 || point.at - points[index - 1].at > 15 * MINUTE2
          ? "M"
          : "L";
      return `${command}${x2(point.at).toFixed(1)} ${y(point.glucose).toFixed(1)}`;
    })
    .join(" ");
  return (
    <figure className="chart">
      <svg viewBox="0 0 360 142" role="img" aria-labelledby={title}>
        <title id={title}>
          CGM from one hour before the meal to three hours after it, in
          milligrams per deciliter
        </title>
        {[min, Math.round((min + max) / 2), max].map((value) => (
          <g key={value}>
            <line
              x1="36"
              x2="340"
              y1={y(value)}
              y2={y(value)}
              className="gridLine"
            />
            <text x="30" y={y(value) + 3} textAnchor="end">
              {value}
            </text>
          </g>
        ))}
        <line
          x1={x2(row.at)}
          x2={x2(row.at)}
          y1="10"
          y2="112"
          className="mealLine"
        />
        <path d={path} className="glucoseLine" />
        {points.map((point) => (
          <circle
            key={point.at}
            cx={x2(point.at)}
            cy={y(point.glucose)}
            r="1.5"
            className="glucosePoint"
          />
        ))}
        {[-60, 0, 60, 120, 180].map((value) => (
          <text
            key={value}
            x={x2(row.at + value * MINUTE2)}
            y="133"
            textAnchor="middle"
          >
            {value === 0
              ? "Meal"
              : `${value > 0 ? "+" : "\u2212"}${Math.abs(value / 60)} h`}
          </text>
        ))}
      </svg>
      <figcaption>
        Vertical scale {min}–{max} mg/dL for this meal. Gaps longer than 15
        minutes are left open.
      </figcaption>
    </figure>
  );
}

// demo/analysis.tsx
import { useState as useState13, useMemo as useMemo8 } from "react";
import { LinePath as LinePath3 } from "@visx/shape";
import { scaleLinear as scaleLinear3 } from "@visx/scale";
import { Group as Group3 } from "@visx/group";
import { AxisLeft as AxisLeft3, AxisBottom as AxisBottom3 } from "@visx/axis";
import { GridRows as GridRows3 } from "@visx/grid";
import { curveMonotoneX as curveMonotoneX3 } from "@visx/curve";
import { ParentSize as ParentSize5 } from "@visx/responsive";

// src/lib/data-quality.ts
function computeCoverage(readings, windowStartMs, windowEndMs) {
  const windowMinutes = Math.max(0, (windowEndMs - windowStartMs) / 6e4);
  const expectedReadings = Math.round(windowMinutes / 5);
  const inWindow = readings
    .filter((r) => r.date >= windowStartMs && r.date <= windowEndMs)
    .sort((a, b) => a.date - b.date);
  const actualReadings = inWindow.length;
  let longestGapMs = 0;
  for (let i = 1; i < inWindow.length; i++) {
    const gap = inWindow[i].date - inWindow[i - 1].date;
    if (gap > longestGapMs) longestGapMs = gap;
  }
  const dayKeys = /* @__PURE__ */ new Set();
  for (const r of inWindow) dayKeys.add(localDateKey(r.date));
  const pctActive =
    expectedReadings > 0
      ? Math.min(100, Math.round((actualReadings / expectedReadings) * 100))
      : 0;
  return {
    pctActive,
    expectedReadings,
    actualReadings,
    longestGapHours: Math.round((longestGapMs / 36e5) * 10) / 10,
    daysWithData: dayKeys.size,
  };
}

// src/lib/insulin-analysis.ts
function extractSiteChanges(treatments) {
  return treatments
    .filter((t) => t.eventType === "Site Change")
    .map((t) => ({
      time: treatmentTime(t),
      date: localDateKey(treatmentTime(t)),
      notes: t.notes || "",
    }))
    .sort((a, b) => a.time - b.time);
}
function getCurrentSiteAge(treatments, now = Date.now()) {
  const changes = extractSiteChanges(treatments);
  if (changes.length === 0) return null;
  const latest = changes[changes.length - 1];
  return Math.round((now - latest.time) / 36e5);
}
function getSiteAgeAt(siteChanges, timestamp) {
  let lastChange = null;
  for (const sc of siteChanges) {
    if (sc.time <= timestamp) lastChange = sc;
    else break;
  }
  if (!lastChange) return null;
  return Math.round((timestamp - lastChange.time) / 36e5);
}
function analyzeSitePeriods(
  readings,
  treatments,
  boluses,
  carbs,
  now = Date.now(),
) {
  const siteChanges = extractSiteChanges(treatments);
  if (siteChanges.length === 0) return [];
  const sorted = [...readings].sort((a, b) => a.date - b.date);
  const periods = [];
  for (let i = 0; i < siteChanges.length; i++) {
    const start2 = siteChanges[i].time;
    const end2 = i < siteChanges.length - 1 ? siteChanges[i + 1].time : now;
    const ageDays = Math.round(((end2 - start2) / 864e5) * 10) / 10;
    const periodReadings = sorted.filter(
      (r) => r.date >= start2 && r.date < end2,
    );
    if (periodReadings.length < 12) continue;
    const values = periodReadings.map((r) => r.sgv);
    const avg = Math.round(values.reduce((s, v) => s + v, 0) / values.length);
    const inRange = values.filter((v) => v >= 70 && v <= 180).length;
    const low = values.filter((v) => v < 70).length;
    const high = values.filter((v) => v > 180).length;
    const periodBoluses = boluses.filter((b) => {
      const bt = treatmentTime(b);
      return bt >= start2 && bt < end2 && (b.insulin || 0) > 0;
    });
    const periodCorrections = periodBoluses.filter((b) => {
      const bt = treatmentTime(b);
      return !carbs.some((c) => Math.abs(treatmentTime(c) - bt) < 30 * 6e4);
    });
    let totalISF = 0;
    let isfCount = 0;
    let effectiveCount = 0;
    for (const corr of periodCorrections) {
      const ct = treatmentTime(corr);
      const pre = sorted.find((r) => Math.abs(r.date - ct) < 10 * 6e4);
      const post = sorted.find(
        (r) => Math.abs(r.date - (ct + 120 * 6e4)) < 10 * 6e4,
      );
      if (pre && post && pre.sgv > 100) {
        const drop = pre.sgv - post.sgv;
        const isf = drop / (corr.insulin || 1);
        totalISF += isf;
        isfCount++;
        if (drop > 10) effectiveCount++;
      }
    }
    const first24h = periodReadings.filter(
      (r) => r.date < start2 + 24 * 60 * 6e4,
    );
    const last24h = periodReadings.filter(
      (r) => r.date >= end2 - 24 * 60 * 6e4,
    );
    const first24hAvg =
      first24h.length > 0
        ? Math.round(first24h.reduce((s, r) => s + r.sgv, 0) / first24h.length)
        : avg;
    const last24hAvg =
      last24h.length > 0
        ? Math.round(last24h.reduce((s, r) => s + r.sgv, 0) / last24h.length)
        : avg;
    periods.push({
      siteChangeTime: start2,
      siteChangeDate: siteChanges[i].date,
      notes: siteChanges[i].notes,
      endTime: end2,
      ageDays,
      avgGlucose: avg,
      tir: Math.round((inRange / values.length) * 100),
      lowPercent: Math.round((low / values.length) * 100),
      highPercent: Math.round((high / values.length) * 100),
      readingCount: values.length,
      avgISF: isfCount > 0 ? Math.round(totalISF / isfCount) : 0,
      correctionCount: isfCount,
      effectiveRate:
        isfCount > 0 ? Math.round((effectiveCount / isfCount) * 100) : 0,
      first24hAvg,
      last24hAvg,
      degradation: last24hAvg - first24hAvg,
    });
  }
  return periods;
}
function findClosestReading(readings, targetTime, toleranceMs = 10 * 6e4) {
  let closest = null;
  let minDiff = Infinity;
  for (const r of readings) {
    const diff = Math.abs(r.date - targetTime);
    if (diff < minDiff && diff <= toleranceMs) {
      minDiff = diff;
      closest = r;
    }
  }
  return closest;
}
function analyzeBolusResponses(readings, boluses, carbs) {
  const sorted = [...readings].sort((a, b) => a.date - b.date);
  const responses = [];
  for (const bolus of boluses) {
    const bTime = treatmentTime(bolus);
    const insulin = bolus.insulin || 0;
    if (insulin <= 0) continue;
    const matchingCarb = carbs.find(
      (c) => Math.abs(treatmentTime(c) - bTime) < 15 * 6e4,
    );
    const preBolus = findClosestReading(sorted, bTime);
    if (!preBolus) continue;
    const trajectory = [];
    let peakGlucose = preBolus.sgv;
    let peakTimeMin = 0;
    let nadirGlucose = preBolus.sgv;
    let nadirTimeMin = 0;
    for (const r of sorted) {
      const minAfter = (r.date - bTime) / 6e4;
      if (minAfter < -5 || minAfter > 240) continue;
      trajectory.push({ minutesAfter: Math.round(minAfter), sgv: r.sgv });
      if (minAfter > 0) {
        if (r.sgv > peakGlucose) {
          peakGlucose = r.sgv;
          peakTimeMin = Math.round(minAfter);
        }
        if (r.sgv < nadirGlucose) {
          nadirGlucose = r.sgv;
          nadirTimeMin = Math.round(minAfter);
        }
      }
    }
    responses.push({
      bolusTime: bTime,
      insulin,
      carbsWithBolus: matchingCarb?.carbs ?? null,
      preBolus: preBolus.sgv,
      glucoseAt30: findClosestReading(sorted, bTime + 30 * 6e4)?.sgv ?? null,
      glucoseAt60: findClosestReading(sorted, bTime + 60 * 6e4)?.sgv ?? null,
      glucoseAt120: findClosestReading(sorted, bTime + 120 * 6e4)?.sgv ?? null,
      glucoseAt180: findClosestReading(sorted, bTime + 180 * 6e4)?.sgv ?? null,
      peakGlucose,
      peakTimeMin,
      nadirGlucose,
      nadirTimeMin,
      trajectory,
    });
  }
  return responses;
}
function analyzeBasalAdequacy(readings, boluses, carbs, basals) {
  const sorted = [...readings].sort((a, b) => a.date - b.date);
  const nonFastingPeriods = [];
  for (const t of [...boluses, ...carbs]) {
    const time2 = treatmentTime(t);
    nonFastingPeriods.push({ start: time2, end: time2 + 4 * 60 * 6e4 });
  }
  function isFasting(time2) {
    return !nonFastingPeriods.some((p) => time2 >= p.start && time2 <= p.end);
  }
  const blocks = [
    { startHour: 0, endHour: 3, label: "12a\u20133a" },
    { startHour: 3, endHour: 6, label: "3a\u20136a" },
    { startHour: 6, endHour: 9, label: "6a\u20139a" },
    { startHour: 9, endHour: 12, label: "9a\u201312p" },
    { startHour: 12, endHour: 15, label: "12p\u20133p" },
    { startHour: 15, endHour: 18, label: "3p\u20136p" },
    { startHour: 18, endHour: 21, label: "6p\u20139p" },
    { startHour: 21, endHour: 24, label: "9p\u201312a" },
  ];
  return blocks.map(({ startHour, endHour, label: label3 }) => {
    const blockReadings = sorted.filter((r) => {
      const h = localHour(r.date);
      return h >= startHour && h < endHour && isFasting(r.date);
    });
    if (blockReadings.length < 6) {
      return {
        startHour,
        endHour,
        label: label3,
        avgGlucoseChange: 0,
        fastingPeriods: 0,
        totalMinutes: 0,
        verdict: "insufficient_data",
        currentBasalRate: findBasalRateForHour(basals, startHour),
      };
    }
    let totalChange = 0;
    let segments = 0;
    for (let i = 1; i < blockReadings.length; i++) {
      const dt = (blockReadings[i].date - blockReadings[i - 1].date) / 36e5;
      if (dt > 0 && dt < 0.5) {
        const dg = blockReadings[i].sgv - blockReadings[i - 1].sgv;
        totalChange += dg / dt;
        segments++;
      }
    }
    const avgChange = segments > 0 ? totalChange / segments : 0;
    const totalMinutes = Math.round(
      (blockReadings[blockReadings.length - 1].date - blockReadings[0].date) /
        6e4,
    );
    let verdict;
    if (Math.abs(avgChange) <= 10) verdict = "adequate";
    else if (avgChange > 10) verdict = "too_low";
    else verdict = "too_high";
    return {
      startHour,
      endHour,
      label: label3,
      avgGlucoseChange: Math.round(avgChange),
      fastingPeriods: segments,
      totalMinutes,
      verdict,
      currentBasalRate: findBasalRateForHour(basals, startHour),
    };
  });
}
function extractFastingTrajectories(readings, boluses, carbs) {
  const sorted = [...readings].sort((a, b) => a.date - b.date);
  const nonFasting = [];
  for (const t of [...boluses, ...carbs]) {
    const time2 = treatmentTime(t);
    nonFasting.push({ start: time2 - 30 * 6e4, end: time2 + 4 * 60 * 6e4 });
  }
  function isFasting(time2) {
    return !nonFasting.some((p) => time2 >= p.start && time2 <= p.end);
  }
  const trajectories = [];
  let currentStretch = [];
  for (const r of sorted) {
    if (isFasting(r.date)) {
      if (
        currentStretch.length === 0 ||
        r.date - currentStretch[currentStretch.length - 1].date < 15 * 6e4
      ) {
        currentStretch.push(r);
      } else {
        if (currentStretch.length >= 12) finalizeStretch(currentStretch);
        currentStretch = [r];
      }
    } else {
      if (currentStretch.length >= 12) finalizeStretch(currentStretch);
      currentStretch = [];
    }
  }
  if (currentStretch.length >= 12) finalizeStretch(currentStretch);
  function finalizeStretch(stretch) {
    const startTime = stretch[0].date;
    const endTime = stretch[stretch.length - 1].date;
    const durationMin = (endTime - startTime) / 6e4;
    if (durationMin < 60) return;
    const baseline = stretch[0].sgv;
    const startHour = localHour(startTime);
    const dateStr = localDateKey(startTime);
    let blockLabel;
    if (startHour >= 0 && startHour < 3) blockLabel = "12a\u20133a";
    else if (startHour < 6) blockLabel = "3a\u20136a";
    else if (startHour < 9) blockLabel = "6a\u20139a";
    else if (startHour < 12) blockLabel = "9a\u201312p";
    else if (startHour < 15) blockLabel = "12p\u20133p";
    else if (startHour < 18) blockLabel = "3p\u20136p";
    else if (startHour < 21) blockLabel = "6p\u20139p";
    else blockLabel = "9p\u201312a";
    const points = stretch.map((r) => ({
      minutesIn: Math.round((r.date - startTime) / 6e4),
      delta: r.sgv - baseline,
    }));
    const capped = points.filter((p) => p.minutesIn <= 240);
    const lastPt = capped[capped.length - 1];
    const driftPerHour =
      lastPt && lastPt.minutesIn > 0
        ? Math.round((lastPt.delta / (lastPt.minutesIn / 60)) * 10) / 10
        : 0;
    trajectories.push({
      blockLabel,
      startHour,
      date: dateStr,
      baseline,
      points: capped,
      durationMin: Math.round(Math.min(durationMin, 240)),
      driftPerHour,
    });
  }
  return trajectories;
}
function findBasalRateForHour(basals, hour) {
  const targetMinute = hour * 60;
  for (const b of basals) {
    const d = new Date(treatmentTime(b));
    const bMin = localHour(d) * 60 + d.getMinutes();
    if (Math.abs(bMin - targetMinute) < 60) {
      return b.rate || b.absolute || null;
    }
  }
  return null;
}
function analyzeCarbRatios(readings, boluses, carbs) {
  const sorted = [...readings].sort((a, b) => a.date - b.date);
  const results = [];
  for (const carb of carbs) {
    const cTime = treatmentTime(carb);
    const carbGrams = carb.carbs || 0;
    if (carbGrams <= 0) continue;
    const matchingBolus = boluses.find(
      (b) => Math.abs(treatmentTime(b) - cTime) < 15 * 6e4,
    );
    if (!matchingBolus || !matchingBolus.insulin) continue;
    const insulin = matchingBolus.insulin;
    const preMeal = findClosestReading(sorted, cTime);
    const at2h = findClosestReading(sorted, cTime + 120 * 6e4);
    if (!preMeal) continue;
    const glucoseAt2h = at2h?.sgv ?? null;
    let outcome;
    if (glucoseAt2h === null) outcome = "in_range";
    else if (glucoseAt2h < 70) outcome = "low";
    else if (glucoseAt2h <= 180) outcome = "in_range";
    else if (glucoseAt2h <= 250) outcome = "high";
    else outcome = "very_high";
    const hour = localHour(cTime);
    let timeOfDay;
    if (hour >= 6 && hour < 10) timeOfDay = "Breakfast";
    else if (hour >= 10 && hour < 14) timeOfDay = "Lunch";
    else if (hour >= 14 && hour < 17) timeOfDay = "Snack";
    else if (hour >= 17 && hour < 22) timeOfDay = "Dinner";
    else timeOfDay = "Late Night";
    results.push({
      mealTime: cTime,
      carbs: carbGrams,
      insulin,
      effectiveRatio: Math.round((carbGrams / insulin) * 10) / 10,
      preMeal: preMeal.sgv,
      glucoseAt2h,
      outcome,
      timeOfDay,
    });
  }
  return results;
}
function analyzeMealEvents(readings, boluses, carbs) {
  const sorted = [...readings].sort((a, b) => a.date - b.date);
  const anchors = [];
  for (const c of carbs) {
    if ((c.carbs || 0) > 0) {
      anchors.push({
        time: treatmentTime(c),
        carbs: c.carbs || 0,
        source: "carb_entry",
      });
    }
  }
  const mealHours = [
    [6, 10],
    // Breakfast
    [11, 14],
    // Lunch
    [17, 21],
    // Dinner
  ];
  for (const b of boluses) {
    if ((b.insulin || 0) < 3) continue;
    const bt = treatmentTime(b);
    const hour = localHour(bt);
    const isMealHour = mealHours.some(([s, e]) => hour >= s && hour < e);
    if (!isMealHour) continue;
    const hasCarbs = carbs.some((c) => {
      const ct = treatmentTime(c);
      return Math.abs(ct - bt) < 30 * 6e4 && (c.carbs || 0) > 0;
    });
    if (hasCarbs) continue;
    const hasAnchor = anchors.some((a) => Math.abs(a.time - bt) < 30 * 6e4);
    if (hasAnchor) continue;
    anchors.push({
      time: bt,
      carbs: 0,
      // unknown carbs
      source: "bolus_inferred",
    });
  }
  anchors.sort((a, b) => a.time - b.time);
  const dedupedAnchors = [];
  for (const anchor of anchors) {
    const overlap = dedupedAnchors.find(
      (existing) => Math.abs(existing.time - anchor.time) < 3 * 60 * 6e4,
    );
    if (overlap) {
      if (
        anchor.source === "carb_entry" &&
        overlap.source === "bolus_inferred"
      ) {
        const idx = dedupedAnchors.indexOf(overlap);
        dedupedAnchors[idx] = anchor;
      } else if (anchor.carbs > overlap.carbs) {
        const idx = dedupedAnchors.indexOf(overlap);
        dedupedAnchors[idx] = anchor;
      }
    } else {
      dedupedAnchors.push(anchor);
    }
  }
  return dedupedAnchors.map((anchor) => {
    const mealTime = anchor.time;
    const mealCarbs = anchor.carbs;
    const nearbyBoluses = boluses.filter((b) => {
      const bt = treatmentTime(b);
      return Math.abs(bt - mealTime) < 30 * 6e4 && (b.insulin || 0) > 0;
    });
    const totalInsulin = nearbyBoluses.reduce(
      (s, b) => s + (b.insulin || 0),
      0,
    );
    const trajectory = [];
    let peakGlucose = 0;
    let peakTimeMin = 0;
    const preMeal = findClosestReading(sorted, mealTime);
    for (const r of sorted) {
      const minAfter = (r.date - mealTime) / 6e4;
      if (minAfter < -5 || minAfter > 240) continue;
      trajectory.push({ minutesAfter: Math.round(minAfter), sgv: r.sgv });
      if (minAfter > 0 && r.sgv > peakGlucose) {
        peakGlucose = r.sgv;
        peakTimeMin = Math.round(minAfter);
      }
    }
    const hour = localHour(mealTime);
    let timeOfDay;
    if (hour >= 6 && hour < 10) timeOfDay = "Breakfast";
    else if (hour >= 10 && hour < 14) timeOfDay = "Lunch";
    else if (hour >= 14 && hour < 17) timeOfDay = "Snack";
    else if (hour >= 17 && hour < 22) timeOfDay = "Dinner";
    else timeOfDay = "Late Night";
    return {
      startTime: mealTime,
      endTime: mealTime,
      totalInsulin: Math.round(totalInsulin * 100) / 100,
      totalCarbs: mealCarbs,
      bolusCount: nearbyBoluses.length,
      preMeal: preMeal?.sgv || 0,
      trajectory,
      glucoseAt60: findClosestReading(sorted, mealTime + 60 * 6e4)?.sgv ?? null,
      glucoseAt120:
        findClosestReading(sorted, mealTime + 120 * 6e4)?.sgv ?? null,
      glucoseAt180:
        findClosestReading(sorted, mealTime + 180 * 6e4)?.sgv ?? null,
      peakGlucose,
      peakTimeMin,
      timeOfDay,
      source: anchor.source,
    };
  });
}
function analyzeISF(readings, boluses, carbs, allTreatments) {
  const sorted = [...readings].sort((a, b) => a.date - b.date);
  const siteChanges = allTreatments ? extractSiteChanges(allTreatments) : [];
  const corrections = boluses.filter((b) => {
    if (!b.insulin || b.insulin <= 0) return false;
    const bt = treatmentTime(b);
    return !carbs.some((c) => Math.abs(treatmentTime(c) - bt) < 30 * 6e4);
  });
  const dataPoints = [];
  for (const corr of corrections) {
    const ct = treatmentTime(corr);
    const pre = findClosestReading(sorted, ct);
    const post = findClosestReading(sorted, ct + 120 * 6e4);
    if (!pre || !post || pre.sgv < 100) continue;
    const drop = pre.sgv - post.sgv;
    const isf = Math.round(drop / (corr.insulin || 1));
    dataPoints.push({
      time: ct,
      hour: localHour(ct),
      insulin: corr.insulin || 0,
      preBolus: pre.sgv,
      glucoseAt2h: post.sgv,
      drop,
      isf,
      effective: drop > 10,
      negative: drop < 0,
      // glucose rose despite correction
      siteAgeHours: getSiteAgeAt(siteChanges, ct),
    });
  }
  const periods = [
    { period: "overnight", label: "Overnight (12a-6a)", startH: 0, endH: 6 },
    { period: "morning", label: "Morning (6a-12p)", startH: 6, endH: 12 },
    { period: "afternoon", label: "Afternoon (12p-6p)", startH: 12, endH: 18 },
    { period: "evening", label: "Evening (6p-12a)", startH: 18, endH: 24 },
  ];
  const byPeriod = periods.map(({ period, label: label3, startH, endH }) => {
    const pts = dataPoints.filter((d) => d.hour >= startH && d.hour < endH);
    if (pts.length === 0) {
      return {
        period,
        label: label3,
        avgISF: 0,
        medianISF: 0,
        dataPoints: pts,
        effectiveRate: 0,
      };
    }
    const isfs = pts.map((d) => d.isf).sort((a, b) => a - b);
    const effective = pts.filter((d) => d.effective).length;
    return {
      period,
      label: label3,
      avgISF: Math.round(isfs.reduce((s, v) => s + v, 0) / isfs.length),
      medianISF: isfs[Math.floor(isfs.length / 2)],
      dataPoints: pts,
      effectiveRate: Math.round((effective / pts.length) * 100),
    };
  });
  return { dataPoints, byPeriod };
}
function analyzeOutOfRangeEpisodes(readings, boluses, carbs, basals) {
  const sorted = [...readings].sort((a, b) => a.date - b.date);
  const episodes = [];
  let currentEpisode = null;
  for (const r of sorted) {
    const isHigh = r.sgv > 250;
    const isLow = r.sgv < 70;
    if (isHigh || isLow) {
      const type = isHigh ? "high" : "low";
      if (currentEpisode && currentEpisode.type === type) {
        currentEpisode.readings.push(r);
      } else {
        if (currentEpisode) finalizeEpisode(currentEpisode);
        currentEpisode = { type, readings: [r] };
      }
    } else {
      if (currentEpisode) finalizeEpisode(currentEpisode);
      currentEpisode = null;
    }
  }
  if (currentEpisode) finalizeEpisode(currentEpisode);
  function finalizeEpisode(ep) {
    const dur =
      (ep.readings[ep.readings.length - 1].date - ep.readings[0].date) / 6e4;
    const minDur = ep.type === "high" ? 30 : 15;
    if (dur < minDur || ep.readings.length < 3) return;
    const startTime = ep.readings[0].date;
    const endTime = ep.readings[ep.readings.length - 1].date;
    const values = ep.readings.map((r) => r.sgv);
    const dt = new Date(startTime);
    const windowStart = startTime - 2 * 60 * 6e4;
    const insulinBefore = boluses
      .filter((b) => {
        const t = treatmentTime(b);
        return t >= windowStart && t <= startTime;
      })
      .reduce((s, b) => s + (b.insulin || 0), 0);
    const carbsBefore = carbs
      .filter((c) => {
        const t = treatmentTime(c);
        return t >= windowStart && t <= startTime;
      })
      .reduce((s, c) => s + (c.carbs || 0), 0);
    const autoCorr = boluses.filter((b) => {
      const t = treatmentTime(b);
      return (
        t >= startTime &&
        t <= endTime &&
        b.enteredBy?.includes("tconnectsync") &&
        (b.insulin || 0) > 0
      );
    }).length;
    const recentBasal = basals.find((b) => {
      const t = treatmentTime(b);
      return t <= startTime && t >= startTime - 60 * 6e4;
    });
    episodes.push({
      startTime,
      endTime,
      durationMin: Math.round(dur),
      type: ep.type,
      peakValue: ep.type === "high" ? maxOf(values) : minOf(values),
      avgValue: Math.round(values.reduce((s, v) => s + v, 0) / values.length),
      hourOfDay: localHour(dt),
      dayOfWeek: dt.toLocaleDateString("en-US", { weekday: "short" }),
      insulinBefore2h: Math.round(insulinBefore * 100) / 100,
      carbsBefore2h: carbsBefore,
      basalRateDuring: recentBasal?.rate || recentBasal?.absolute || null,
      controlIQCorrections: autoCorr,
      readings: ep.readings.length,
    });
  }
  const clusters = [];
  const highEps = episodes.filter((e) => e.type === "high");
  const blocks = [
    { label: "Overnight Highs (12a-6a)", startH: 0, endH: 6 },
    { label: "Morning Highs (6a-12p)", startH: 6, endH: 12 },
    { label: "Afternoon Highs (12p-6p)", startH: 12, endH: 18 },
    { label: "Evening Highs (6p-12a)", startH: 18, endH: 24 },
  ];
  for (const block of blocks) {
    const eps = highEps.filter(
      (e) => e.hourOfDay >= block.startH && e.hourOfDay < block.endH,
    );
    if (eps.length < 2) continue;
    const avgCorr =
      eps.reduce((s, e) => s + e.controlIQCorrections, 0) / eps.length;
    const avgInsulin =
      eps.reduce((s, e) => s + e.insulinBefore2h, 0) / eps.length;
    const avgCarbs = eps.reduce((s, e) => s + e.carbsBefore2h, 0) / eps.length;
    let possibleCause = "";
    if (avgCorr > 3 && eps.some((e) => e.durationMin > 120)) {
      possibleCause =
        "Control-IQ delivering multiple corrections with poor effect \u2014 possible site absorption issue or insulin resistance";
    } else if (avgCarbs > 30 && avgInsulin < 3) {
      possibleCause = "High carb intake with relatively low insulin coverage";
    } else if (block.startH === 0 && avgCorr > 2) {
      possibleCause =
        "Overnight resistance pattern \u2014 may correlate with growth hormone dose, high-fat dinner, or aging infusion site";
    } else {
      possibleCause =
        "Recurring pattern in this time window \u2014 review with endo";
    }
    const dayCounts = /* @__PURE__ */ new Map();
    eps.forEach((e) =>
      dayCounts.set(e.dayOfWeek, (dayCounts.get(e.dayOfWeek) || 0) + 1),
    );
    const topDay = [...dayCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    const commonDay =
      topDay && topDay[1] >= eps.length * 0.5 ? topDay[0] : null;
    clusters.push({
      label: block.label,
      episodes: eps,
      commonHour: Math.round(
        eps.reduce((s, e) => s + e.hourOfDay, 0) / eps.length,
      ),
      commonDay,
      avgDuration: Math.round(
        eps.reduce((s, e) => s + e.durationMin, 0) / eps.length,
      ),
      avgPeak: Math.round(
        eps.reduce((s, e) => s + e.peakValue, 0) / eps.length,
      ),
      possibleCause,
    });
  }
  const lowEps = episodes.filter((e) => e.type === "low");
  const lowBlocks = [
    { label: "Overnight Lows (12a-6a)", startH: 0, endH: 6 },
    { label: "Daytime Lows (6a-6p)", startH: 6, endH: 18 },
    { label: "Evening Lows (6p-12a)", startH: 18, endH: 24 },
  ];
  for (const block of lowBlocks) {
    const eps = lowEps.filter(
      (e) => e.hourOfDay >= block.startH && e.hourOfDay < block.endH,
    );
    if (eps.length < 2) continue;
    let possibleCause = "";
    if (block.startH === 0) {
      possibleCause =
        "Overnight lows may indicate: basal rate too high, missed growth hormone dose (reduces insulin resistance), or overcorrection from evening bolus";
    } else {
      possibleCause =
        "Recurring low pattern \u2014 review basal rate and bolus timing with endo";
    }
    clusters.push({
      label: block.label,
      episodes: eps,
      commonHour: Math.round(
        eps.reduce((s, e) => s + e.hourOfDay, 0) / eps.length,
      ),
      commonDay: null,
      avgDuration: Math.round(
        eps.reduce((s, e) => s + e.durationMin, 0) / eps.length,
      ),
      avgPeak: Math.round(
        eps.reduce((s, e) => s + e.peakValue, 0) / eps.length,
      ),
      possibleCause,
    });
  }
  return { episodes, clusters };
}

// demo/analysis.tsx
var SUB_TABS = [
  { key: "meals", label: "After Meals" },
  { key: "isf", label: "Corrections" },
  { key: "basal", label: "Basal Rates" },
  { key: "carb", label: "Carb Coverage" },
  { key: "sites", label: "Pump Sites" },
  { key: "episodes", label: "Highs & Lows" },
  { key: "overnight", label: "Overnight" },
];
var MIN_SAMPLE = 4;
var DURATION_OPTIONS = [
  { label: "7 days", days: 7 },
  { label: "14 days", days: 14 },
];
function Analysis({ s }) {
  const [subTab, setSubTab] = useState13("meals");
  const [durationDays, setDurationDays] = useState13(14);
  const [endDate, setEndDate] = useState13(dates[13]);
  const filterWindow = useMemo8(() => {
    const stop = end - (13 - dates.indexOf(endDate)) * 864e5;
    return { start: stop - durationDays * 864e5, end: stop - 1 };
  }, [endDate, durationDays]);
  const { readings, allTreatments, boluses, carbs, basals } = useMemo8(() => {
    const inside2 = (t) => t >= filterWindow.start && t <= filterWindow.end;
    const allTreatments2 = s.data.treatments.filter((t) => inside2(t.mills));
    return {
      readings: s.data.entries.filter((r) => inside2(r.date)),
      allTreatments: allTreatments2,
      boluses: allTreatments2.filter((t) => t.insulin),
      carbs: allTreatments2.filter((t) => t.carbs),
      basals: allTreatments2.filter((t) => t.eventType === "Temp Basal"),
    };
  }, [s, filterWindow]);
  const mealEvents = useMemo8(
    () => analyzeMealEvents(readings, boluses, carbs),
    [readings, boluses, carbs],
  );
  const bolusResponses = useMemo8(
    () => analyzeBolusResponses(readings, boluses, carbs),
    [readings, boluses, carbs],
  );
  const basalAnalysis = useMemo8(
    () => analyzeBasalAdequacy(readings, boluses, carbs, basals),
    [readings, boluses, carbs, basals],
  );
  const carbRatios = useMemo8(
    () => analyzeCarbRatios(readings, boluses, carbs),
    [readings, boluses, carbs],
  );
  const isfAnalysis = useMemo8(
    () => analyzeISF(readings, boluses, carbs, allTreatments),
    [readings, boluses, carbs, allTreatments],
  );
  const sitePeriods = useMemo8(
    () =>
      analyzeSitePeriods(
        readings,
        allTreatments,
        boluses,
        carbs,
        filterWindow.end,
      ),
    [readings, allTreatments, boluses, carbs],
  );
  const currentSiteAge = useMemo8(
    () => getCurrentSiteAge(allTreatments, filterWindow.end),
    [allTreatments],
  );
  const fastingTrajectories = useMemo8(
    () => extractFastingTrajectories(readings, boluses, carbs),
    [readings, boluses, carbs],
  );
  const episodeAnalysis = useMemo8(
    () => analyzeOutOfRangeEpisodes(readings, boluses, carbs, basals),
    [readings, boluses, carbs, basals],
  );
  const coverage = useMemo8(
    () => computeCoverage(readings, filterWindow.start, filterWindow.end),
    [readings, filterWindow],
  );
  return (
    <div className="min-h-screen bg-[var(--background)]">
      <div className="max-w-6xl mx-auto px-4 py-6 space-y-4">
        {/* Sub-tabs — full width, wrapping */}
        <div className="flex flex-wrap items-center gap-1.5">
          {SUB_TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setSubTab(tab.key)}
              className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${subTab === tab.key ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--bg-elevated)]"}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Date range controls — separate row below tabs */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            {DURATION_OPTIONS.map((opt) => (
              <button
                key={opt.days}
                onClick={() => {
                  setDurationDays(opt.days);
                  if (opt.days === 14) setEndDate(dates[13]);
                }}
                className={`px-2.5 py-1.5 rounded text-xs font-medium transition-colors ${durationDays === opt.days ? "bg-[var(--bg-elevated)] text-[var(--foreground)]" : "text-[var(--text-secondary)] hover:text-[var(--foreground)]"}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
            <span>ending</span>
            <input
              type="date"
              value={endDate}
              min={dates[durationDays - 1]}
              max={dates[13]}
              onChange={(e) =>
                dates.indexOf(e.target.value) >= durationDays - 1 &&
                setEndDate(e.target.value)
              }
              className="bg-[var(--bg-elevated)] border border-[var(--border)] rounded px-2 py-1.5 text-xs text-[var(--foreground)] font-[family-name:var(--font-geist-mono)] [color-scheme:dark]"
            />
          </div>
          <span className="text-xs text-[var(--text-secondary)]">
            {readings.length} readings · {boluses.length} boluses ·{" "}
            {carbs.length} carb entries
          </span>
          {readings.length > 0 && (
            <span
              className={`text-xs ${coverage.pctActive < 70 ? "text-amber-400" : "text-[var(--text-secondary)]"}`}
              title={`${coverage.actualReadings} of ~${coverage.expectedReadings} expected readings \xB7 ${coverage.daysWithData} days with data`}
            >
              CGM active {coverage.pctActive}% · longest gap{" "}
              {coverage.longestGapHours}h
            </span>
          )}
        </div>

        {subTab === "meals" && (
          <MealResponsePanel events={mealEvents} durationDays={durationDays} />
        )}
        {subTab === "isf" && <ISFPanel analysis={isfAnalysis} />}
        {subTab === "basal" && (
          <BasalAdequacyPanel
            analysis={basalAnalysis}
            trajectories={fastingTrajectories}
          />
        )}
        {subTab === "carb" && <CarbRatioPanel results={carbRatios} />}
        {subTab === "episodes" && <EpisodesPanel analysis={episodeAnalysis} />}
        {subTab === "overnight" && <OvernightPanel readings={readings} />}
        {subTab === "sites" && (
          <SitePanel periods={sitePeriods} currentAgeHours={currentSiteAge} />
        )}
      </div>
    </div>
  );
}
function BasalAdequacyPanel({ analysis, trajectories = [] }) {
  const [selectedBlock, setSelectedBlock] = useState13(null);
  const filteredTrajectories = selectedBlock
    ? trajectories.filter((t) => t.blockLabel === selectedBlock)
    : trajectories;
  const avgByBlock = useMemo8(() => {
    const map = /* @__PURE__ */ new Map();
    const blocks = [...new Set(filteredTrajectories.map((t) => t.blockLabel))];
    for (const block of blocks) {
      const blockTrajs = filteredTrajectories.filter(
        (t) => t.blockLabel === block,
      );
      const slots = /* @__PURE__ */ new Map();
      for (const traj of blockTrajs) {
        for (const pt of traj.points) {
          const bucket = Math.round(pt.minutesIn / 10) * 10;
          if (!slots.has(bucket)) slots.set(bucket, []);
          slots.get(bucket).push(pt.delta);
        }
      }
      const avg = [...slots.entries()]
        .map(([min, deltas]) => ({
          minutesIn: min,
          avgDelta: Math.round(
            deltas.reduce((s, d) => s + d, 0) / deltas.length,
          ),
        }))
        .sort((a, b) => a.minutesIn - b.minutesIn);
      map.set(block, avg);
    }
    return map;
  }, [filteredTrajectories]);
  const BLOCK_COLORS = {
    "12a\u20133a": "#7c4dff",
    "3a\u20136a": "#42a5f5",
    "6a\u20139a": "#66bb6a",
    "9a\u201312p": "#ffa726",
    "12p\u20133p": "#ef5350",
    "3p\u20136p": "#ab47bc",
    "6p\u20139p": "#26c6da",
    "9p\u201312a": "#ec407a",
  };
  return (
    <div className="space-y-4">
      {/* Summary cards — clickable to filter */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] p-4">
        <div className="text-xs text-[var(--text-secondary)] uppercase tracking-wider mb-1">
          Basal Adequacy by Time Block
        </div>
        <div className="text-[11px] text-[var(--text-secondary)] mb-4">
          Click a time block to filter the chart. Each line = a fasting period,
          normalized to Δ from start. Rising = basal too low. Falling = too
          high. Flat = adequate.
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {analysis.map((block) => {
            const isSelected = selectedBlock === block.label;
            const trajCount = trajectories.filter(
              (t) => t.blockLabel === block.label,
            ).length;
            return (
              <div
                key={block.label}
                onClick={() =>
                  setSelectedBlock(isSelected ? null : block.label)
                }
                className={`rounded-xl p-3 cursor-pointer transition-all ${isSelected ? "bg-[var(--accent)]/10 border-2 border-[var(--accent)]/30" : "bg-[var(--bg-elevated)] border-2 border-transparent hover:border-[var(--border-hover)]"}`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] text-[var(--text-secondary)] font-medium">
                    {block.label}
                  </span>
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{
                      backgroundColor: BLOCK_COLORS[block.label] || "#666",
                    }}
                  />
                </div>

                {block.verdict === "insufficient_data" ||
                trajCount < MIN_SAMPLE ? (
                  <div className="text-xs text-[var(--text-secondary)]">
                    {trajCount === 0
                      ? "No fasting data"
                      : `insufficient data (n<${MIN_SAMPLE})`}
                  </div>
                ) : (
                  <>
                    <div className="flex items-baseline gap-1">
                      <span
                        className={`text-xl font-semibold tabular-nums ${block.verdict === "adequate" ? "text-[var(--glucose-in-range)]" : "text-amber-400"}`}
                      >
                        {block.avgGlucoseChange > 0 ? "+" : ""}
                        {block.avgGlucoseChange}
                      </span>
                      <span className="text-xs text-[var(--text-secondary)]">
                        mg/dL/hr
                      </span>
                    </div>
                    <div className="mt-1 text-[11px]">
                      {block.verdict === "adequate" && (
                        <span className="text-[var(--glucose-in-range)]">
                          ✓ Adequate
                        </span>
                      )}
                      {block.verdict === "too_low" && (
                        <span className="text-amber-400">↑ Too low</span>
                      )}
                      {block.verdict === "too_high" && (
                        <span className="text-amber-400">↓ Too high</span>
                      )}
                    </div>
                    <div className="mt-1 text-[10px] text-[var(--text-secondary)]">
                      {trajCount} fasting periods
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Fasting trajectory chart */}
      {filteredTrajectories.length > 0 && (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] overflow-hidden">
          <div className="p-3">
            <div className="text-xs text-[var(--text-secondary)] uppercase tracking-wider">
              Fasting Glucose Drift{" "}
              {selectedBlock ? `\u2014 ${selectedBlock}` : "\u2014 All Blocks"}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              {filteredTrajectories.length} fasting periods. Y-axis = change
              from starting glucose (0 = flat = correct basal). Bold = average
              per time block. Faint = individual periods.
            </div>
          </div>
          <ParentSize5>
            {({ width }) =>
              width > 0 ? (
                <FastingTrajectoryChart
                  trajectories={filteredTrajectories}
                  avgByBlock={avgByBlock}
                  blockColors={BLOCK_COLORS}
                  width={width}
                  height={300}
                />
              ) : null
            }
          </ParentSize5>
        </div>
      )}

      <div className="rounded-2xl bg-amber-500/5 border border-amber-500/10 p-4 text-xs text-[var(--text-secondary)]">
        ⚕️ This analysis shows patterns in fasting glucose data. It is not
        medical advice. Always discuss basal rate changes with your
        endocrinologist.
      </div>
    </div>
  );
}
var MEAL_COLORS_CR = {
  Breakfast: "#ef5350",
  Lunch: "#42a5f5",
  Snack: "#66bb6a",
  Dinner: "#ffa726",
  "Late Night": "#ab47bc",
};
function CarbRatioPanel({ results }) {
  const [selectedMeal, setSelectedMeal] = useState13(null);
  const byMeal = /* @__PURE__ */ new Map();
  for (const r of results) {
    if (!byMeal.has(r.timeOfDay)) byMeal.set(r.timeOfDay, []);
    byMeal.get(r.timeOfDay).push(r);
  }
  const filtered = selectedMeal
    ? results.filter((r) => r.timeOfDay === selectedMeal)
    : results;
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] p-4">
        <div className="text-xs text-[var(--text-secondary)] uppercase tracking-wider mb-1">
          Carb Ratio Effectiveness
        </div>
        <div className="text-[11px] text-[var(--text-secondary)] mb-4">
          Click a meal type to filter. Green = in range at 2h. Amber = high. Red
          = very high.
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {["Breakfast", "Lunch", "Snack", "Dinner"].map((meal) => {
            const meals = byMeal.get(meal) || [];
            const isSelected = selectedMeal === meal;
            if (meals.length < MIN_SAMPLE) {
              return (
                <div
                  key={meal}
                  className="rounded-xl bg-[var(--bg-elevated)] p-3"
                >
                  <div className="text-[11px] text-[var(--text-secondary)] font-medium mb-2">
                    {meal}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {meals.length === 0
                      ? "No data"
                      : `insufficient data (n<${MIN_SAMPLE})`}
                  </div>
                </div>
              );
            }
            const inRange = meals.filter(
              (m) => m.outcome === "in_range",
            ).length;
            const successRate = Math.round((inRange / meals.length) * 100);
            const avgRatio =
              Math.round(
                (meals.reduce((s, m) => s + m.effectiveRatio, 0) /
                  meals.length) *
                  10,
              ) / 10;
            const avg2h = meals.filter((m) => m.glucoseAt2h !== null);
            const avg2hGlucose =
              avg2h.length > 0
                ? Math.round(
                    avg2h.reduce((s, m) => s + (m.glucoseAt2h || 0), 0) /
                      avg2h.length,
                  )
                : null;
            return (
              <div
                key={meal}
                onClick={() => setSelectedMeal(isSelected ? null : meal)}
                className={`rounded-xl p-3 cursor-pointer transition-all ${isSelected ? "bg-[var(--accent)]/10 border-2 border-[var(--accent)]/30" : "bg-[var(--bg-elevated)] border-2 border-transparent hover:border-[var(--border-hover)]"}`}
              >
                <div
                  className="text-base font-semibold mb-2"
                  style={{ color: MEAL_COLORS_CR[meal] || "var(--foreground)" }}
                >
                  {meal}
                </div>
                <div className="flex items-baseline gap-1">
                  <span
                    className={`text-xl font-semibold tabular-nums ${successRate >= 70 ? "text-[var(--glucose-in-range)]" : successRate >= 50 ? "text-amber-400" : "text-red-400"}`}
                  >
                    {successRate}%
                  </span>
                  <span className="text-xs text-[var(--text-secondary)]">
                    in range
                  </span>
                </div>
                <div className="mt-1 text-[10px] text-[var(--text-secondary)]">
                  Avg ratio: 1:{avgRatio} · {meals.length} meals
                </div>
                {avg2hGlucose && (
                  <div className="text-[10px] text-[var(--text-secondary)]">
                    Avg 2h glucose: {avg2hGlucose} mg/dL
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Detail table — filtered */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] overflow-hidden">
        <div className="max-h-80 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-[var(--bg-surface)]">
              <tr className="text-[var(--text-secondary)] text-[11px] uppercase tracking-wider">
                <th className="text-left px-3 py-2 font-medium">Time</th>
                <th className="text-left px-3 py-2 font-medium">Meal</th>
                <th className="text-right px-3 py-2 font-medium">Carbs</th>
                <th className="text-right px-3 py-2 font-medium">Dose</th>
                <th className="text-right px-3 py-2 font-medium">Ratio</th>
                <th className="text-right px-3 py-2 font-medium">Pre</th>
                <th className="text-right px-3 py-2 font-medium">2h Post</th>
                <th className="text-right px-3 py-2 font-medium">Result</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 50).map((r, i) => (
                <tr
                  key={i}
                  className="border-t border-[var(--border)] hover:bg-[var(--bg-elevated)]"
                >
                  <td className="px-3 py-1.5 text-xs font-[family-name:var(--font-geist-mono)] text-[var(--text-secondary)]">
                    {new Date(r.mealTime).toLocaleDateString([], {
                      timeZone: "America/New_York",
                      month: "short",
                      day: "numeric",
                    })}{" "}
                    {new Date(r.mealTime).toLocaleTimeString([], {
                      timeZone: "America/New_York",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </td>
                  <td
                    className="px-3 py-1.5 text-xs font-medium"
                    style={{
                      color: MEAL_COLORS_CR[r.timeOfDay] || "var(--foreground)",
                    }}
                  >
                    {r.timeOfDay}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-[var(--carb-amber)]">
                    {r.carbs}g
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-[var(--insulin-blue)]">
                    {r.insulin}U
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    1:{r.effectiveRatio}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {r.preMeal}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {r.glucoseAt2h ?? "\u2014"}
                  </td>
                  <td className="px-3 py-1.5 text-right text-xs">
                    <span
                      className={`px-1.5 py-0.5 rounded ${r.outcome === "in_range" ? "bg-emerald-500/10 text-emerald-400" : r.outcome === "low" ? "bg-red-500/10 text-red-400" : r.outcome === "high" ? "bg-amber-500/10 text-amber-400" : "bg-red-500/10 text-red-400"}`}
                    >
                      {r.outcome === "in_range"
                        ? "\u2713"
                        : r.outcome === "low"
                          ? "LOW"
                          : r.outcome === "high"
                            ? "HIGH"
                            : "V.HIGH"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-2xl bg-amber-500/5 border border-amber-500/10 p-4 text-xs text-[var(--text-secondary)]">
        ⚕️ This analysis compares actual vs expected glucose outcomes. It is not
        medical advice. Discuss carb ratio changes with your endocrinologist.
      </div>
    </div>
  );
}
var MEAL_COLORS = {
  Breakfast: "#ef5350",
  Lunch: "#42a5f5",
  Snack: "#66bb6a",
  Dinner: "#ffa726",
};
function MealResponsePanel({ events, durationDays = 14 }) {
  const [viewMode, setViewMode] = useState13("normalized");
  const [selectedMeal, setSelectedMeal] = useState13(null);
  const meals = events.filter(
    (e) => e.totalCarbs > 0 && e.trajectory.length > 3,
  );
  const byType = /* @__PURE__ */ new Map();
  for (const m of meals) {
    if (!byType.has(m.timeOfDay)) byType.set(m.timeOfDay, []);
    byType.get(m.timeOfDay).push(m);
  }
  const avgTrajectories = /* @__PURE__ */ new Map();
  for (const [type, typeMeals] of byType) {
    const slots = /* @__PURE__ */ new Map();
    for (const meal of typeMeals) {
      const baseline = meal.preMeal || meal.trajectory[0]?.sgv || 0;
      for (const pt of meal.trajectory) {
        const bucket = Math.round(pt.minutesAfter / 10) * 10;
        if (bucket < -10 || bucket > 240) continue;
        if (!slots.has(bucket))
          slots.set(bucket, { deltas: [], absolutes: [] });
        slots.get(bucket).deltas.push(pt.sgv - baseline);
        slots.get(bucket).absolutes.push(pt.sgv);
      }
    }
    const avg = [...slots.entries()]
      .map(([min, { deltas, absolutes }]) => ({
        minutesAfter: min,
        avgDelta: Math.round(deltas.reduce((s, v) => s + v, 0) / deltas.length),
        avgAbsolute: Math.round(
          absolutes.reduce((s, v) => s + v, 0) / absolutes.length,
        ),
      }))
      .sort((a, b) => a.minutesAfter - b.minutesAfter);
    avgTrajectories.set(type, avg);
  }
  const filtered = selectedMeal
    ? meals.filter((m) => m.timeOfDay === selectedMeal)
    : meals;
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] overflow-hidden">
        <div className="p-3 flex items-center justify-between">
          <div>
            <div className="text-xs text-[var(--text-secondary)] uppercase tracking-wider">
              Meal Response ({durationDays} days)
            </div>
            <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              Entries less than three hours apart count once. Each curve needs
              at least four readings. Bold lines = average per meal type. Faint
              = individual meals.
              {viewMode === "normalized"
                ? " Y-axis shows change from pre-meal glucose."
                : " Y-axis shows absolute glucose."}
            </div>
          </div>
          <div className="flex gap-1">
            <button
              onClick={() => setViewMode("normalized")}
              className={`px-2.5 py-1 rounded text-[11px] font-medium ${viewMode === "normalized" ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"}`}
            >
              Δ Change
            </button>
            <button
              onClick={() => setViewMode("absolute")}
              className={`px-2.5 py-1 rounded text-[11px] font-medium ${viewMode === "absolute" ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"}`}
            >
              Absolute
            </button>
          </div>
        </div>

        {/* Meal type filter pills */}
        <div className="px-3 pb-2 flex items-center gap-1.5">
          <button
            onClick={() => setSelectedMeal(null)}
            className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${!selectedMeal ? "bg-[var(--bg-elevated)] text-[var(--foreground)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"}`}
          >
            All ({meals.length})
          </button>
          {["Breakfast", "Lunch", "Snack", "Dinner"].map((type) => {
            const count2 = byType.get(type)?.length || 0;
            if (count2 === 0) return null;
            return (
              <button
                key={type}
                onClick={() =>
                  setSelectedMeal(selectedMeal === type ? null : type)
                }
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors flex items-center gap-1 ${selectedMeal === type ? "bg-[var(--bg-elevated)] text-[var(--foreground)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"}`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: MEAL_COLORS[type] }}
                />
                {type} ({count2})
              </button>
            );
          })}
        </div>

        <ParentSize5>
          {({ width }) =>
            width > 0 ? (
              <MealResponseChart
                meals={filtered}
                avgTrajectories={
                  selectedMeal
                    ? /* @__PURE__ */ new Map([
                        [selectedMeal, avgTrajectories.get(selectedMeal) || []],
                      ])
                    : avgTrajectories
                }
                viewMode={viewMode}
                width={width}
                height={320}
              />
            ) : null
          }
        </ParentSize5>
      </div>

      {/* Per-meal-type summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {["Breakfast", "Lunch", "Snack", "Dinner"].map((type) => {
          const typeMeals = byType.get(type) || [];
          if (typeMeals.length < MIN_SAMPLE)
            return (
              <div
                key={type}
                className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] p-4"
              >
                <div className="flex items-center gap-1.5 mb-1">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: MEAL_COLORS[type] }}
                  />
                  <span className="text-xs text-[var(--text-secondary)] uppercase tracking-wider">
                    {type}
                  </span>
                </div>
                <div className="text-xs text-[var(--text-secondary)]">
                  {typeMeals.length === 0
                    ? "No data"
                    : `insufficient data (n<${MIN_SAMPLE})`}
                </div>
              </div>
            );
          const avgPeak = Math.round(
            typeMeals.reduce((s, m) => s + m.peakGlucose, 0) / typeMeals.length,
          );
          const avgPeakTime = Math.round(
            typeMeals.reduce((s, m) => s + m.peakTimeMin, 0) / typeMeals.length,
          );
          const avgCarbs = Math.round(
            typeMeals.reduce((s, m) => s + m.totalCarbs, 0) / typeMeals.length,
          );
          const avgInsulin = (
            typeMeals.reduce((s, m) => s + m.totalInsulin, 0) / typeMeals.length
          ).toFixed(1);
          const at2h = typeMeals.filter((m) => m.glucoseAt120 !== null);
          const avg2h =
            at2h.length > 0
              ? Math.round(
                  at2h.reduce((s, m) => s + (m.glucoseAt120 || 0), 0) /
                    at2h.length,
                )
              : null;
          const inRange2h = at2h.filter(
            (m) => (m.glucoseAt120 || 0) >= 70 && (m.glucoseAt120 || 0) <= 180,
          ).length;
          const successRate =
            at2h.length > 0 ? Math.round((inRange2h / at2h.length) * 100) : 0;
          return (
            <div
              key={type}
              className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] p-4 hover:border-[var(--border-hover)] transition-colors cursor-pointer"
              onClick={() =>
                setSelectedMeal(selectedMeal === type ? null : type)
              }
            >
              <div className="flex items-center gap-1.5 mb-2">
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: MEAL_COLORS[type] }}
                />
                <span className="text-xs text-[var(--text-secondary)] uppercase tracking-wider">
                  {type}
                </span>
                <span className="text-[10px] text-[var(--text-secondary)] ml-auto">
                  {typeMeals.length} meals
                </span>
              </div>
              <div className="text-xl font-semibold tabular-nums">
                {avgPeak}{" "}
                <span className="text-xs text-[var(--text-secondary)] font-normal">
                  peak
                </span>
              </div>
              <div className="text-[10px] text-[var(--text-secondary)] mt-1 space-y-0.5">
                <div>
                  Peak at ~{avgPeakTime}m · {avgCarbs}g avg carbs · {avgInsulin}
                  U avg
                </div>
                {avg2h && (
                  <div>
                    2h glucose: {avg2h} · {successRate}% in range at 2h
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Meal detail table */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] overflow-hidden">
        <div className="max-h-80 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-[var(--bg-surface)]">
              <tr className="text-[var(--text-secondary)] text-[11px] uppercase tracking-wider">
                <th className="text-left px-3 py-2 font-medium">Time</th>
                <th className="text-left px-3 py-2 font-medium">Meal</th>
                <th className="text-right px-3 py-2 font-medium">Carbs</th>
                <th className="text-right px-3 py-2 font-medium">Insulin</th>
                <th className="text-right px-3 py-2 font-medium">Pre</th>
                <th className="text-right px-3 py-2 font-medium">Peak</th>
                <th className="text-right px-3 py-2 font-medium">Δ Rise</th>
                <th className="text-right px-3 py-2 font-medium">2h</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 50).map((e, i) => {
                const rise = e.peakGlucose - e.preMeal;
                return (
                  <tr
                    key={i}
                    className="border-t border-[var(--border)] hover:bg-[var(--bg-elevated)]"
                  >
                    <td className="px-3 py-1.5 text-xs font-[family-name:var(--font-geist-mono)] text-[var(--text-secondary)]">
                      {new Date(e.startTime).toLocaleDateString([], {
                        timeZone: "America/New_York",
                        month: "short",
                        day: "numeric",
                      })}{" "}
                      {new Date(e.startTime).toLocaleTimeString([], {
                        timeZone: "America/New_York",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="px-3 py-1.5">
                      <span className="flex items-center gap-1 text-xs">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: MEAL_COLORS[e.timeOfDay] }}
                        />
                        {e.timeOfDay}
                      </span>
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[var(--carb-amber)]">
                      {e.totalCarbs}g
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[var(--insulin-blue)]">
                      {e.totalInsulin}U
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {e.preMeal}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {e.peakGlucose}{" "}
                      <span className="text-[10px] text-[var(--text-secondary)]">
                        @{e.peakTimeMin}m
                      </span>
                    </td>
                    <td
                      className={`px-3 py-1.5 text-right tabular-nums ${rise > 80 ? "text-red-400" : rise > 50 ? "text-amber-400" : "text-[var(--glucose-in-range)]"}`}
                    >
                      +{rise}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {e.glucoseAt120 ?? "\u2014"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
function MealResponseChart({
  meals,
  avgTrajectories,
  viewMode,
  width,
  height,
}) {
  const margin3 = { top: 16, right: 16, bottom: 40, left: 52 };
  const innerW = width - margin3.left - margin3.right;
  const innerH = height - margin3.top - margin3.bottom;
  const xScale = scaleLinear3({ domain: [-10, 240], range: [0, innerW] });
  const deltas = meals.flatMap((m) =>
    m.trajectory.map((pt) => pt.sgv - (m.preMeal || m.trajectory[0].sgv)),
  );
  const yDomain =
    viewMode === "normalized"
      ? [Math.min(-80, ...deltas), Math.max(150, ...deltas)]
      : [40, 350];
  const yScale = scaleLinear3({
    domain: yDomain,
    range: [innerH, 0],
    nice: true,
  });
  return (
    <svg width={width} height={height}>
      <Group3 left={margin3.left} top={margin3.top}>
        {/* Target band or zero line */}
        {viewMode === "normalized" ? (
          <line
            x1={0}
            x2={innerW}
            y1={yScale(0)}
            y2={yScale(0)}
            stroke="var(--text-secondary)"
            strokeWidth={1}
            strokeDasharray="4,4"
            opacity={0.3}
          />
        ) : (
          <rect
            x={0}
            y={yScale(180)}
            width={innerW}
            height={yScale(70) - yScale(180)}
            fill="var(--range-band)"
          />
        )}

        <GridRows3
          scale={yScale}
          width={innerW}
          stroke="var(--grid-line)"
          numTicks={6}
        />

        {/* Bolus time marker */}
        <line
          x1={xScale(0)}
          x2={xScale(0)}
          y1={0}
          y2={innerH}
          stroke="var(--text-secondary)"
          strokeWidth={1}
          strokeDasharray="3,3"
          opacity={0.3}
        />

        {/* Individual meal curves (faint) */}
        {meals.map((meal, i) => {
          const baseline = meal.preMeal || meal.trajectory[0]?.sgv || 0;
          return (
            <LinePath3
              key={i}
              data={meal.trajectory.filter(
                (pt) => pt.minutesAfter >= -10 && pt.minutesAfter <= 240,
              )}
              x={(d) => xScale(d.minutesAfter)}
              y={(d) => {
                const val =
                  viewMode === "normalized" ? d.sgv - baseline : d.sgv;
                return yScale(Math.min(Math.max(val, yDomain[0]), yDomain[1]));
              }}
              stroke={MEAL_COLORS[meal.timeOfDay] || "var(--text-secondary)"}
              strokeWidth={1}
              curve={curveMonotoneX3}
              opacity={0.15}
            />
          );
        })}

        {/* Average curves (bold) */}
        {[...avgTrajectories.entries()].map(([type, pts]) => (
          <LinePath3
            key={type}
            data={pts}
            x={(d) => xScale(d.minutesAfter)}
            y={(d) => {
              const val =
                viewMode === "normalized" ? d.avgDelta : d.avgAbsolute;
              return yScale(Math.min(Math.max(val, yDomain[0]), yDomain[1]));
            }}
            stroke={MEAL_COLORS[type] || "var(--accent)"}
            strokeWidth={3}
            curve={curveMonotoneX3}
            opacity={0.9}
            strokeLinecap="round"
          />
        ))}

        <AxisLeft3
          scale={yScale}
          numTicks={6}
          stroke="var(--border)"
          tickStroke="var(--border)"
          tickFormat={(v) =>
            viewMode === "normalized"
              ? `${Number(v) > 0 ? "+" : ""}${v}`
              : `${v}`
          }
          tickLabelProps={() => ({
            fill: "var(--text-secondary)",
            fontSize: 11,
            fontFamily: "var(--font-geist-mono)",
            textAnchor: "end",
            dx: -4,
            dy: 3,
          })}
        />
        <AxisBottom3
          scale={xScale}
          top={innerH}
          stroke="var(--border)"
          tickStroke="var(--border)"
          tickValues={[0, 30, 60, 90, 120, 180, 240]}
          tickFormat={(v) => `${v}m`}
          tickLabelProps={() => ({
            fill: "var(--text-secondary)",
            fontSize: 11,
            fontFamily: "var(--font-geist-mono)",
            textAnchor: "middle",
            dy: 4,
          })}
        />

        {/* Y-axis label */}
        <text
          x={-innerH / 2}
          y={-40}
          transform="rotate(-90)"
          textAnchor="middle"
          fill="var(--text-secondary)"
          fontSize={10}
          fontFamily="var(--font-geist-mono)"
        >
          {viewMode === "normalized" ? "\u0394 mg/dL from pre-meal" : "mg/dL"}
        </text>
      </Group3>
    </svg>
  );
}
function ISFPanel({ analysis }) {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] p-4">
        <div className="text-xs text-[var(--text-secondary)] uppercase tracking-wider mb-1">
          Insulin Sensitivity by Time of Day
        </div>
        <div className="text-[11px] text-[var(--text-secondary)] mb-4">
          Observed ISF (mg/dL drop per unit) from correction boluses with no
          carbs nearby. Higher = more sensitive. Negative = insulin was
          ineffective (possible site issue).
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {analysis.byPeriod.map((p) => (
            <div
              key={p.period}
              className="rounded-xl bg-[var(--bg-elevated)] p-3"
            >
              <div className="text-[11px] text-[var(--text-secondary)] mb-2">
                {p.label}
              </div>
              {p.dataPoints.length < MIN_SAMPLE ? (
                <div className="text-xs text-[var(--text-secondary)]">
                  {p.dataPoints.length === 0
                    ? "No data"
                    : `insufficient data (n<${MIN_SAMPLE})`}
                </div>
              ) : (
                <>
                  <div className="flex items-baseline gap-1">
                    <span
                      className={`text-2xl font-semibold tabular-nums ${p.avgISF > 0 ? "" : "text-red-400"}`}
                    >
                      {p.avgISF}
                    </span>
                    <span className="text-xs text-[var(--text-secondary)]">
                      mg/dL/U
                    </span>
                  </div>
                  <div className="mt-1 text-[10px] text-[var(--text-secondary)]">
                    Median: {p.medianISF} · {p.dataPoints.length} corrections
                  </div>
                  <div className="mt-1">
                    <div className="flex items-center justify-between text-[10px] text-[var(--text-secondary)]">
                      <span>Effective</span>
                      <span
                        className={`tabular-nums ${p.effectiveRate >= 70 ? "text-[var(--glucose-in-range)]" : p.effectiveRate >= 40 ? "text-amber-400" : "text-red-400"}`}
                      >
                        {p.effectiveRate}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--bg-surface)] mt-0.5 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${p.effectiveRate}%`,
                          backgroundColor:
                            p.effectiveRate >= 70
                              ? "var(--glucose-in-range)"
                              : p.effectiveRate >= 40
                                ? "var(--carb-amber)"
                                : "var(--glucose-urgent-high)",
                        }}
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ISF scatter plot by hour */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] overflow-hidden">
        <div className="p-3 text-xs text-[var(--text-secondary)] uppercase tracking-wider">
          ISF by Hour
        </div>
        <ParentSize5>
          {({ width }) =>
            width > 0 ? (
              <ISFScatterChart
                dataPoints={analysis.dataPoints}
                width={width}
                height={250}
              />
            ) : null
          }
        </ParentSize5>
      </div>

      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] overflow-hidden">
        <div className="max-h-64 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-[var(--bg-surface)]">
              <tr className="text-[var(--text-secondary)] text-[11px] uppercase tracking-wider">
                <th className="text-left px-3 py-2 font-medium">Time</th>
                <th className="text-right px-3 py-2 font-medium">Dose</th>
                <th className="text-right px-3 py-2 font-medium">Pre</th>
                <th className="text-right px-3 py-2 font-medium">2h Post</th>
                <th className="text-right px-3 py-2 font-medium">Drop</th>
                <th className="text-right px-3 py-2 font-medium">ISF</th>
                <th className="text-right px-3 py-2 font-medium">Result</th>
              </tr>
            </thead>
            <tbody>
              {analysis.dataPoints.slice(0, 40).map((d, i) => (
                <tr
                  key={i}
                  className="border-t border-[var(--border)] hover:bg-[var(--bg-elevated)]"
                >
                  <td className="px-3 py-1.5 text-xs font-[family-name:var(--font-geist-mono)] text-[var(--text-secondary)]">
                    {new Date(d.time).toLocaleDateString([], {
                      timeZone: "America/New_York",
                      month: "short",
                      day: "numeric",
                    })}{" "}
                    {new Date(d.time).toLocaleTimeString([], {
                      timeZone: "America/New_York",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-[var(--insulin-blue)]">
                    {d.insulin}U
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {d.preBolus}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {d.glucoseAt2h}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {d.drop > 0 ? `-${d.drop}` : `+${Math.abs(d.drop)}`}
                  </td>
                  <td
                    className={`px-3 py-1.5 text-right tabular-nums font-medium ${d.isf > 0 ? "" : "text-red-400"}`}
                  >
                    {d.isf}
                  </td>
                  <td className="px-3 py-1.5 text-right">
                    <span
                      className={`text-xs px-1.5 py-0.5 rounded ${d.effective ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400"}`}
                    >
                      {d.effective ? "\u2713" : "\u2717"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-2xl bg-amber-500/5 border border-amber-500/10 p-4 text-xs text-[var(--text-secondary)]">
        ⚕️ Negative or very low ISF values may indicate site absorption
        problems, insulin degradation, or unusual insulin resistance. Discuss
        persistent patterns with your endocrinologist.
      </div>
    </div>
  );
}
function ISFScatterChart({ dataPoints, width, height }) {
  const margin3 = { top: 16, right: 16, bottom: 32, left: 44 };
  const innerW = width - margin3.left - margin3.right;
  const innerH = height - margin3.top - margin3.bottom;
  const xScale = scaleLinear3({ domain: [0, 24], range: [0, innerW] });
  const maxISF = Math.max(
    150,
    ...dataPoints.filter((d) => d.isf > 0).map((d) => d.isf),
  );
  const minISF = Math.min(-50, ...dataPoints.map((d) => d.isf));
  const yScale = scaleLinear3({
    domain: [minISF, maxISF],
    range: [innerH, 0],
    nice: true,
  });
  return (
    <svg width={width} height={height}>
      <Group3 left={margin3.left} top={margin3.top}>
        <GridRows3
          scale={yScale}
          width={innerW}
          stroke="var(--grid-line)"
          numTicks={5}
        />
        <line
          x1={0}
          x2={innerW}
          y1={yScale(0)}
          y2={yScale(0)}
          stroke="var(--text-secondary)"
          strokeDasharray="3,3"
          opacity={0.3}
        />
        {dataPoints.map((d, i) => (
          <circle
            key={i}
            cx={xScale(d.hour + (d.time % 36e5) / 36e5)}
            cy={yScale(d.isf)}
            r={Math.max(3, d.insulin * 2)}
            fill={
              d.effective ? "var(--insulin-blue)" : "var(--glucose-urgent-high)"
            }
            opacity={0.6}
          />
        ))}
        <AxisLeft3
          scale={yScale}
          numTicks={5}
          stroke="var(--border)"
          tickStroke="var(--border)"
          tickLabelProps={() => ({
            fill: "var(--text-secondary)",
            fontSize: 10,
            fontFamily: "var(--font-geist-mono)",
            textAnchor: "end",
            dx: -4,
            dy: 3,
          })}
        />
        <AxisBottom3
          scale={xScale}
          top={innerH}
          stroke="var(--border)"
          tickStroke="var(--border)"
          tickValues={[0, 3, 6, 9, 12, 15, 18, 21]}
          tickFormat={(v) => {
            const n = Number(v);
            return n === 0
              ? "12a"
              : n === 12
                ? "12p"
                : n < 12
                  ? n + "a"
                  : n - 12 + "p";
          }}
          tickLabelProps={() => ({
            fill: "var(--text-secondary)",
            fontSize: 10,
            fontFamily: "var(--font-geist-mono)",
            textAnchor: "middle",
            dy: 4,
          })}
        />
      </Group3>
    </svg>
  );
}
function EpisodesPanel({ analysis }) {
  const { episodes, clusters } = analysis;
  const [selectedCluster, setSelectedCluster] = useState13(null);
  const [typeFilter, setTypeFilter] = useState13("all");
  const highs = episodes.filter((e) => e.type === "high");
  const lows = episodes.filter((e) => e.type === "low");
  let filtered = episodes;
  if (selectedCluster !== null && clusters[selectedCluster]) {
    const clusterEps = clusters[selectedCluster].episodes;
    filtered = clusterEps;
  }
  if (typeFilter !== "all") {
    filtered = filtered.filter((e) => e.type === typeFilter);
  }
  return (
    <div className="space-y-4">
      {/* Type filter pills */}
      <div className="flex items-center gap-1">
        {[
          { key: "all", label: `All (${episodes.length})` },
          { key: "high", label: `Highs (${highs.length})` },
          { key: "low", label: `Lows (${lows.length})` },
        ].map((f) => (
          <button
            key={f.key}
            onClick={() => {
              setTypeFilter(f.key);
              setSelectedCluster(null);
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${typeFilter === f.key && selectedCluster === null ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {clusters.length > 0 && (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] p-4">
          <div className="text-xs text-[var(--text-secondary)] uppercase tracking-wider mb-3">
            Pattern Clusters — click to filter
          </div>
          <div className="space-y-3">
            {clusters.map((c, i) => {
              const isSelected = selectedCluster === i;
              return (
                <div
                  key={i}
                  onClick={() => {
                    setSelectedCluster(isSelected ? null : i);
                    setTypeFilter("all");
                  }}
                  className={`rounded-xl p-3 cursor-pointer transition-all ${isSelected ? "ring-2 ring-[var(--accent)] " : ""}${c.label.includes("Low") ? "bg-red-500/5 border border-red-500/10" : "bg-amber-500/5 border border-amber-500/10"}`}
                >
                  <div className="font-medium text-sm mb-1">{c.label}</div>
                  <div className="text-xs text-[var(--text-secondary)] mb-2">
                    {c.episodes.length} episodes · avg {c.avgDuration} min · avg
                    peak {c.avgPeak} mg/dL
                    {c.commonDay && ` \xB7 mostly on ${c.commonDay}s`}
                  </div>
                  <div className="text-xs text-[var(--foreground)] opacity-80">
                    💡 {c.possibleCause}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard2 label="Showing" value={filtered.length} detail="episodes" />
        <StatCard2
          label="High Episodes"
          value={highs.length}
          detail=">250 for 30+ min"
        />
        <StatCard2
          label="Low Episodes"
          value={lows.length}
          detail="<70 for 15+ min"
        />
        <StatCard2
          label="Avg Duration"
          value={
            filtered.length > 0
              ? Math.round(
                  filtered.reduce((s, e) => s + e.durationMin, 0) /
                    filtered.length,
                )
              : "\u2014"
          }
          unit="min"
        />
      </div>

      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] overflow-hidden">
        <div className="max-h-80 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-[var(--bg-surface)]">
              <tr className="text-[var(--text-secondary)] text-[11px] uppercase tracking-wider">
                <th className="text-left px-3 py-2 font-medium">Start</th>
                <th className="text-left px-3 py-2 font-medium">Type</th>
                <th className="text-right px-3 py-2 font-medium">Duration</th>
                <th className="text-right px-3 py-2 font-medium">Peak</th>
                <th className="text-right px-3 py-2 font-medium">
                  Insulin 2h Before
                </th>
                <th className="text-right px-3 py-2 font-medium">
                  Carbs 2h Before
                </th>
                <th className="text-right px-3 py-2 font-medium">Auto-Corr</th>
              </tr>
            </thead>
            <tbody>
              {filtered
                .sort((a, b) => b.startTime - a.startTime)
                .slice(0, 30)
                .map((e, i) => (
                  <tr
                    key={i}
                    className="border-t border-[var(--border)] hover:bg-[var(--bg-elevated)]"
                  >
                    <td className="px-3 py-1.5 text-xs font-[family-name:var(--font-geist-mono)] text-[var(--text-secondary)]">
                      {e.dayOfWeek}{" "}
                      {new Date(e.startTime).toLocaleTimeString([], {
                        timeZone: "America/New_York",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="px-3 py-1.5">
                      <span
                        className={`text-xs px-1.5 py-0.5 rounded ${e.type === "high" ? "bg-amber-500/10 text-amber-400" : "bg-red-500/10 text-red-400"}`}
                      >
                        {e.type === "high" ? "HIGH" : "LOW"}
                      </span>
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {e.durationMin}m
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums font-medium">
                      {e.peakValue}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[var(--insulin-blue)]">
                      {e.insulinBefore2h}U
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[var(--carb-amber)]">
                      {e.carbsBefore2h}g
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {e.controlIQCorrections}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
function OvernightPanel({ readings }) {
  const nights = dates.flatMap((date2, i) => {
    const sunrise = end - (14 - i) * 864e5 + 6 * 36e5;
    const values = readings
      .filter((r) => r.date >= sunrise - 8 * 36e5 && r.date < sunrise)
      .map((r) => r.sgv);
    if (values.length !== 96) return [];
    return [
      {
        date: date2,
        mean: Math.round(values.reduce((a, b) => a + b, 0) / values.length),
        min: Math.min(...values),
        max: Math.max(...values),
        low: values.filter((v) => v < 70).length,
        high: values.filter((v) => v > 180).length,
      },
    ];
  });
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard2
          label="Complete nights"
          value={nights.length}
          detail="10 PM to 6 AM ET"
        />
        <StatCard2
          label="Lowest"
          value={Math.min(...nights.map((n) => n.min))}
          unit="mg/dL"
        />
        <StatCard2
          label="Highest"
          value={Math.max(...nights.map((n) => n.max))}
          unit="mg/dL"
        />
        <StatCard2
          label="Readings"
          value={96 * nights.length}
          detail="96 per night"
        />
      </div>
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] overflow-hidden p-4">
        <h2 className="text-xs uppercase tracking-wider text-[var(--text-secondary)]">
          Overnight glucose · mg/dL
        </h2>
        <p className="text-sm my-3">
          Each row ends on the date shown. Partial nights are excluded. Low and
          high counts refer to readings.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr>
                {["Morning", "Mean", "Min", "Max", "Below 70", "Above 180"].map(
                  (h) => (
                    <th key={h} className="p-3 text-right whitespace-nowrap">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {nights.map((n) => (
                <tr key={n.date} className="border-t border-[var(--border)]">
                  {Object.values(n).map((v, j) => (
                    <td key={j} className="p-3 text-right whitespace-nowrap">
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
function FastingTrajectoryChart({
  trajectories,
  avgByBlock,
  blockColors,
  width,
  height,
}) {
  const margin3 = { top: 16, right: 16, bottom: 40, left: 52 };
  const innerW = width - margin3.left - margin3.right;
  const innerH = height - margin3.top - margin3.bottom;
  const xScale = scaleLinear3({ domain: [0, 240], range: [0, innerW] });
  const allDeltas = trajectories.flatMap((t) => t.points.map((p) => p.delta));
  const minD = Math.min(-40, ...allDeltas);
  const maxD = Math.max(40, ...allDeltas);
  const yScale = scaleLinear3({
    domain: [minD, maxD],
    range: [innerH, 0],
    nice: true,
  });
  return (
    <svg width={width} height={height}>
      <Group3 left={margin3.left} top={margin3.top}>
        <GridRows3
          scale={yScale}
          width={innerW}
          stroke="var(--grid-line)"
          numTicks={5}
        />

        {/* Zero line (flat = correct basal) */}
        <line
          x1={0}
          x2={innerW}
          y1={yScale(0)}
          y2={yScale(0)}
          stroke="var(--glucose-in-range)"
          strokeWidth={1.5}
          strokeDasharray="6,3"
          opacity={0.5}
        />

        {/* Individual fasting trajectories (faint) */}
        {trajectories.map((traj, i) => (
          <LinePath3
            key={i}
            data={traj.points}
            x={(d) => xScale(d.minutesIn)}
            y={(d) => yScale(Math.min(Math.max(d.delta, minD), maxD))}
            stroke={blockColors[traj.blockLabel] || "var(--text-secondary)"}
            strokeWidth={1}
            curve={curveMonotoneX3}
            opacity={0.15}
          />
        ))}

        {/* Average trajectories per block (bold) */}
        {[...avgByBlock.entries()].map(([block, pts]) => (
          <LinePath3
            key={block}
            data={pts}
            x={(d) => xScale(d.minutesIn)}
            y={(d) => yScale(Math.min(Math.max(d.avgDelta, minD), maxD))}
            stroke={blockColors[block] || "var(--accent)"}
            strokeWidth={3}
            curve={curveMonotoneX3}
            opacity={0.9}
            strokeLinecap="round"
          />
        ))}

        {/* Y-axis label */}
        <text
          x={-innerH / 2}
          y={-40}
          transform="rotate(-90)"
          textAnchor="middle"
          fill="var(--text-secondary)"
          fontSize={10}
          fontFamily="var(--font-geist-mono)"
        >
          Δ mg/dL from fasting start
        </text>

        <AxisLeft3
          scale={yScale}
          numTicks={5}
          stroke="var(--border)"
          tickStroke="var(--border)"
          tickFormat={(v) => `${Number(v) > 0 ? "+" : ""}${v}`}
          tickLabelProps={() => ({
            fill: "var(--text-secondary)",
            fontSize: 11,
            fontFamily: "var(--font-geist-mono)",
            textAnchor: "end",
            dx: -4,
            dy: 3,
          })}
        />
        <AxisBottom3
          scale={xScale}
          top={innerH}
          stroke="var(--border)"
          tickStroke="var(--border)"
          tickValues={[0, 30, 60, 90, 120, 180, 240]}
          tickFormat={(v) => `${v}m`}
          tickLabelProps={() => ({
            fill: "var(--text-secondary)",
            fontSize: 11,
            fontFamily: "var(--font-geist-mono)",
            textAnchor: "middle",
            dy: 4,
          })}
        />
      </Group3>
    </svg>
  );
}
function SitePanel({ periods, currentAgeHours }) {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] p-4">
        <div className="text-xs text-[var(--text-secondary)] uppercase tracking-wider mb-1">
          Infusion Site Analysis
        </div>
        <div className="text-[11px] text-[var(--text-secondary)] mb-4">
          Tracks glucose quality and insulin effectiveness per infusion site.
          Detects degradation over time — rising glucose and decreasing ISF
          effectiveness in older sites can indicate absorption issues.
        </div>

        {/* Current site age */}
        {currentAgeHours !== null && (
          <div className="flex items-center gap-3 mb-4 p-3 rounded-xl bg-[var(--bg-elevated)]">
            <div className="text-xs text-[var(--text-secondary)]">
              Current Site Age:
            </div>
            <div
              className={`text-xl font-semibold tabular-nums ${currentAgeHours > 72 ? "text-red-400" : currentAgeHours > 48 ? "text-amber-400" : "text-[var(--glucose-in-range)]"}`}
            >
              {currentAgeHours < 24
                ? `${currentAgeHours}h`
                : `${(currentAgeHours / 24).toFixed(1)} days`}
            </div>
            {currentAgeHours > 72 && (
              <span className="text-xs px-2 py-0.5 rounded bg-red-500/10 text-red-400">
                Over 72 hours
              </span>
            )}
          </div>
        )}

        {periods.length === 0 ? (
          <div className="text-sm text-[var(--text-secondary)]">
            No site change data found in this period.
          </div>
        ) : (
          <div className="space-y-3">
            {periods.map((p, i) => {
              const degraded = p.degradation > 20;
              const isfDegraded = p.effectiveRate < 50 && p.correctionCount > 2;
              return (
                <div
                  key={i}
                  className={`rounded-xl p-4 ${degraded || isfDegraded ? "bg-amber-500/5 border border-amber-500/10" : "bg-[var(--bg-elevated)]"}`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <span className="font-medium text-sm">
                        Site started {p.siteChangeDate}
                      </span>
                      <span className="text-xs text-[var(--text-secondary)] ml-2">
                        {p.notes}
                      </span>
                    </div>
                    <span
                      className={`text-xs px-2 py-0.5 rounded ${p.ageDays > 3 ? "bg-red-500/10 text-red-400" : p.ageDays > 2 ? "bg-amber-500/10 text-amber-400" : "bg-emerald-500/10 text-emerald-400"}`}
                    >
                      {p.ageDays} days
                    </span>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                    <div>
                      <div className="text-[var(--text-secondary)]">
                        Avg Glucose
                      </div>
                      <div className="font-semibold tabular-nums">
                        {p.avgGlucose} mg/dL
                      </div>
                    </div>
                    <div>
                      <div className="text-[var(--text-secondary)]">TIR</div>
                      <div
                        className={`font-semibold tabular-nums ${p.tir >= 70 ? "text-[var(--glucose-in-range)]" : "text-amber-400"}`}
                      >
                        {p.tir}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[var(--text-secondary)]">
                        Avg ISF
                      </div>
                      <div
                        className={`font-semibold tabular-nums ${p.avgISF > 0 ? "" : "text-red-400"}`}
                      >
                        {p.correctionCount > 0
                          ? `${p.avgISF} mg/dL/U`
                          : "\u2014"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[var(--text-secondary)]">
                        Corrections Effective
                      </div>
                      <div
                        className={`font-semibold tabular-nums ${p.effectiveRate >= 70 ? "text-[var(--glucose-in-range)]" : p.effectiveRate >= 40 ? "text-amber-400" : "text-red-400"}`}
                      >
                        {p.correctionCount > 0
                          ? `${p.effectiveRate}% (${p.correctionCount})`
                          : "\u2014"}
                      </div>
                    </div>
                  </div>

                  {/* Degradation indicator */}
                  {p.ageDays > 1 && (
                    <div className="mt-3 pt-2 border-t border-[var(--border)]">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--text-secondary)]">
                          First 24h avg → Last 24h avg
                        </span>
                        <span
                          className={`tabular-nums font-medium ${p.degradation > 20 ? "text-red-400" : p.degradation > 10 ? "text-amber-400" : "text-[var(--glucose-in-range)]"}`}
                        >
                          {p.first24hAvg} → {p.last24hAvg}
                          {p.degradation > 0
                            ? ` (+${p.degradation})`
                            : ` (${p.degradation})`}
                        </span>
                      </div>
                      {degraded && (
                        <div className="text-xs text-amber-400 mt-1">
                          ⚠ Glucose averaged {p.degradation} mg/dL higher by end
                          of site — possible absorption degradation
                        </div>
                      )}
                      {isfDegraded && (
                        <div className="text-xs text-amber-400 mt-1">
                          ⚠ Only {p.effectiveRate}% of corrections were
                          effective — insulin may not be absorbing well
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
function StatCard2({ label: label3, value, unit, detail }) {
  return (
    <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border)] p-4">
      <div className="text-xs text-[var(--text-secondary)] uppercase tracking-wider mb-1">
        {label3}
      </div>
      <div className="flex items-baseline gap-1">
        <span className="text-2xl font-semibold tabular-nums">{value}</span>
        {unit && (
          <span className="text-sm text-[var(--text-secondary)]">{unit}</span>
        )}
      </div>
      {detail && (
        <div className="text-xs text-[var(--text-secondary)] mt-1">
          {detail}
        </div>
      )}
    </div>
  );
}

// demo/main.tsx
var cases = [
  [
    "history",
    "A consistent history",
    "Twelve similar lunches support an adjustment from the baseline calculation.",
  ],
  [
    "mixed",
    "Mixed outcomes",
    "Three of twelve similar lunches were followed by lows. The card retains the baseline.",
  ],
  [
    "sparse",
    "Too few matches",
    "Only six lunches match. The card withholds a personalized estimate.",
  ],
];
function ReviewGallery() {
  return (
    <section id="bolus" aria-labelledby="review-title">
      <b>CLINICAL SOFTWARE REVIEW　/　FICTIONAL CASES</b>
      <h2 id="review-title">How history changes the bolus screen</h2>
      <p>
        These SwiftUI captures show the same simulated meal with three different
        histories. They stay fixed when you regenerate the chart. No pump is
        connected. These examples are for discussion only.
      </p>
      <div className="captures">
        {cases.map(([key, title, caption]) => (
          <figure key={key}>
            <h3>{title}</h3>
            <img
              src={captures[key]}
              alt={"Simulated meal bolus screen. " + caption}
              width="760"
              height="810"
            />
            <figcaption>{caption}</figcaption>
          </figure>
        ))}
      </div>
      <p>
        ClearSugar 2 personalization · Baseline calculator by the faBolus
        authors, ported from James Woglom’s pumpX2. Fictional screenshots for
        software review only.
      </p>
      <a href="#day">Back to the day chart ↑</a>
    </section>
  );
}
var generate = () => simulate(crypto.getRandomValues(new Uint32Array(1))[0]);
function Demo() {
  const [s, replace] = useState14(generate);
  const [generation, setGeneration] = useState14(0);
  const [date2, choose] = useState14(dates.at(-1));
  const [hash, setHash] = useState14(location.hash);
  useEffect7(() => {
    const change = () => {
      setHash(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const [slug, params] = hash
    .slice(1)
    .replace(/^intelligence\//, "")
    .split("?");
  const route =
    slug === "live"
      ? "today/live"
      : slug === "lab"
        ? "models/lab"
        : slug === "intelligence" || !slug
          ? "today"
          : slug;
  const query = new URLSearchParams(params);
  const selected = query.get("date") || "";
  const d = dates.includes(selected) ? selected : date2;
  useEffect7(() => {
    if (dates.includes(selected)) choose(selected);
  }, [selected]);
  return (
    <Shell
      route={route}
      reset={() => {
        replace(generate());
        setGeneration((n) => n + 1);
        if (params) location.hash = hash.split("?")[0];
      }}
    >
      {route === "bolus" ? (
        <ReviewGallery />
      ) : route === "day" || route === "trends" ? (
        <Trends key={generation} s={s} date={d} choose={choose} />
      ) : route === "dashboard" ? (
        <Dashboard s={s} />
      ) : route === "analysis" ? (
        <Analysis s={s} />
      ) : route === "meals" ? (
        <Meals key={generation} s={s} />
      ) : route === "insights" ? (
        <Insights s={s} />
      ) : (
        <Intelligence
          key={hash + generation}
          s={s}
          route={route}
          query={query}
          date={d}
          choose={choose}
        />
      )}
    </Shell>
  );
}
createRoot(document.getElementById("app")).render(<Demo />);
