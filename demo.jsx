// demo/main.tsx
import { createRoot } from "react-dom/client";
import { useState as useState9, useEffect as useEffect4 } from "react";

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
function iobSeries(treatments, profile, from, to, stepMs2) {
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
  for (let ms = from; ms <= to; ms += stepMs2) {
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
      <div className="ci">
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
        <main className="ci-content">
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
  if (route === "dashboard")
    return (
      <div className="ci-stack">
        <section className="ci-card">
          <h1>Dashboard</h1>
          <Stats
            rows={[
              ["Sensor glucose", s.rows.at(-1)[1] + " mg/dL"],
              ["Last reading", "11:55 PM ET"],
              [
                "Time in range \xB7 14 days",
                pct(
                  s.rows.filter((r) => r[1] >= 70 && r[1] <= 180).length /
                    s.rows.length,
                ),
              ],
            ]}
          />
          <div className="demo-controls">
            <select
              aria-label="Review date"
              value={date2}
              onChange={(e) => choose(e.target.value)}
            >
              {dates.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
            <a className="ci-button" href={url("today")}>
              Open Intelligence →
            </a>
          </div>
        </section>
        <DayPlot s={s} date={date2} />
      </div>
    );
  if (route === "meals")
    return (
      <section className="ci-card">
        <h1>Meals</h1>
        <p>Fictional entries · Eastern time · Open a meal for a replay.</p>
        <Table
          columns={["Time", "Carbs", "Glucose \xB7 mg/dL", "Replay"]}
          rows={[...s.meals]
            .reverse()
            .map(([t, , v]) => [
              time(t),
              v + " g",
              s.rows[at(t)][1],
              <a href={link("replay", t)}>Replay →</a>,
            ])}
        />
      </section>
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
      insights: Findings,
      analysis: Grid,
    }[route] ?? Today;
  return <Page {...props} />;
}

// src/components/trends/DayChart.tsx
import {
  useMemo as useMemo3,
  useRef as useRef4,
  useState as useState8,
} from "react";
import { ParentSize } from "@visx/responsive";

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
function linear(d0, d1, r0, r1) {
  const k = (r1 - r0) / (d1 - d0 || 1);
  const f = (v) => r0 + (v - d0) * k;
  f.invert = (px) => d0 + (px - r0) / (k || 1);
  return f;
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

// src/components/trends/DayChart.tsx
var M = { left: 44, right: 16 };
var LABEL_ROWS = 2;
var ROW_H = 11;
var LABEL_ZONE = LABEL_ROWS * ROW_H + 2;
var MARKER_ZONE = 28;
var LANE_H = LABEL_ZONE + MARKER_ZONE;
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
function Chart({ day: day2, width, showControlIq }) {
  const [hover, setHover] = useState8(null);
  const wrap = useRef4(null);
  const inner = Math.max(100, width - M.left - M.right);
  const t0 = Date.parse(day2.start);
  const lastForecast = day2.forecast?.length
    ? Date.parse(day2.forecast[day2.forecast.length - 1].t)
    : 0;
  const t1 = Math.max(Date.parse(day2.end), lastForecast);
  const x2 = useMemo3(() => linear(t0, t1, 0, inner), [t0, t1, inner]);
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
  const basalTop = yTop + GLUCOSE_H + GAP;
  const bMax = Math.max(1.5, ...day2.basal.map((b) => b.rate)) * 1.15;
  const yB = linear(0, bMax, BASAL_H, 0);
  const iobTop = basalTop + BASAL_H + GAP;
  const iMax =
    Math.max(
      1,
      ...day2.iob.map((p) => p.units),
      ...day2.pumpIob.map((p) => p.units),
    ) * 1.15;
  const yI = linear(0, iMax, IOB_H, 0);
  const gTimes = useMemo3(
    () => day2.glucose.map((g) => ({ ms: Date.parse(g.t), v: g.mgdl })),
    [day2.glucose],
  );
  const iobTimes = useMemo3(() => {
    const spans2 = day2.basal.map((b) => [
      Date.parse(b.start),
      Date.parse(b.end),
    ]);
    return day2.iob
      .map((p) => ({ ms: Date.parse(p.t), v: p.units }))
      .filter((p) => spans2.some(([a, b]) => p.ms >= a && p.ms < b));
  }, [day2]);
  const pumpTimes = useMemo3(
    () => day2.pumpIob.map((p) => ({ ms: Date.parse(p.t), v: p.units })),
    [day2.pumpIob],
  );
  const fTimes = useMemo3(
    () => (day2.forecast ?? []).map((f) => ({ ms: Date.parse(f.t), ...f })),
    [day2.forecast],
  );
  const labels = useMemo3(() => {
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
    return placeLabels(items, { minX: 0, maxX: inner, maxRows: LABEL_ROWS });
  }, [day2.boluses, day2.loggedCarbs, x2, inner]);
  const eventLabels = useMemo3(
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
    tip = { left: M.left + x2(hover), rows };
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
        <g transform={`translate(${M.left},0)`}>
          {/* Bolus and carb markers with non-overlapping labels */}
          {day2.boluses.map((b) => {
            const h = Math.max(4, (b.units / maxUnits) * (MARKER_ZONE - 4));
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
              y={LABEL_ZONE - 2 - l.row * ROW_H}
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
          <g transform={`translate(0,${basalTop})`}>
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
      <ParentSize debounceTime={50}>
        {({ width }) =>
          width > 0 ? (
            <Chart day={day2} width={width} showControlIq={showControlIq} />
          ) : null
        }
      </ParentSize>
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
  const [s, replace] = useState9(generate);
  const [generation, setGeneration] = useState9(0);
  const [date2, choose] = useState9(dates.at(-1));
  const [hash, setHash] = useState9(location.hash);
  useEffect4(() => {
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
  useEffect4(() => {
    if (dates.includes(selected)) choose(selected);
  }, [selected]);
  const { entries, treatments, profile } = s.data;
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
        <div className="dayview">
          <h1>Trends</h1>
          <div className="td-tools">
            <a className="ci-button" href="#intelligence/patterns/overview">
              14-day patterns
            </a>
            <label>
              Day{" "}
              <select
                value={d}
                onChange={(e) => (location.hash = "day?date=" + e.target.value)}
              >
                {dates.map((day2) => (
                  <option key={day2}>{day2}</option>
                ))}
              </select>
            </label>
          </div>
          <DayReport
            day={buildTrendDay({
              date: d,
              now: end - stepMs,
              readings: entries,
              treatments,
              profile,
              forecast: null,
              forecastUnavailableReason: "Demo",
              pumpIob: [],
            })}
          />
        </div>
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
var stepMs = 3e5;
createRoot(document.getElementById("app")).render(<Demo />);
