// demo/main.tsx
import { createRoot } from "react-dom/client";
import { useState as useState3, useEffect as useEffect2 } from "react";

// demo/intelligence.tsx
import { useState, useEffect, useRef } from "react";
var pages = ["Today", "Live", "Models", "Replay", "Patterns", "Lab", "Data"];
var mean = (a) => a.reduce((s, n) => s + n, 0) / a.length;
var pct = (v, test) => Math.round((100 * v.filter(test).length) / v.length);
var inRange = (n) => n >= 70 && n <= 180;
var pad = (n) => String(n).padStart(2, "0");
var clock = (i) => pad(Math.floor(i / 12) % 24) + ":" + pad((i % 12) * 5);
var predict = (v, i, n) =>
  Math.max(
    40,
    Math.min(
      310,
      Math.round(v[i] + (v[i] - v[i - 3]) * 2 * (1 - Math.exp(-n / 6))),
    ),
  );
var period = (i) => (i < 120 ? "Morning" : i < 192 ? "Midday" : "Evening");
function Chart({ v, start = 0, cut, observed = true, events = [] }) {
  const ref = useRef(null);
  const [width, resize] = useState(720);
  const [cursor, move] = useState(null);
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => resize(e.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const x = (i) => 36 + ((width - 54) * i) / (v.length - 1);
  const y = (g) => 224 - (g - 30) * 0.68;
  const line = (a, offset = 0) =>
    a.map((n, i) => x(i + offset) + "," + y(n)).join(" ");
  const end = cut != null && !observed ? cut : v.length - 1;
  const idx = Math.min(cursor ?? end, end);
  const ticks = width < 510 ? 3 : 6;
  const projection =
    cut == null ? [] : v.slice(cut).map((_, i) => predict(v, cut, i));
  return (
    <div ref={ref} className="plot">
      <div className="key">
        <span>● Glucose · mg/dL</span>
        {events.length > 0 && <span>◆ Meal</span>}
        {cut != null && <span>┄ Trend estimate</span>}
        <output>
          {clock(start + idx)}　{v[idx]} mg/dL
        </output>
      </div>
      <svg
        role="img"
        aria-label="Simulated glucose in mg/dL by Eastern time. Shading marks 70 to 180."
        width="100%"
        height="254"
        style={{ touchAction: "pan-y" }}
        onPointerMove={(e) =>
          move(
            Math.max(
              0,
              Math.round(
                ((e.clientX -
                  e.currentTarget.getBoundingClientRect().left -
                  36) /
                  (width - 54)) *
                  (v.length - 1),
              ),
            ),
          )
        }
        onPointerDown={(e) =>
          move(
            Math.max(
              0,
              Math.round(
                ((e.clientX -
                  e.currentTarget.getBoundingClientRect().left -
                  36) /
                  (width - 54)) *
                  (v.length - 1),
              ),
            ),
          )
        }
        onPointerLeave={() => move(null)}
      >
        <rect
          x={36}
          y={y(180)}
          width={Math.max(0, width - 54)}
          height={y(70) - y(180)}
          fill="#193831"
        />
        {[70, 120, 180, 250, 300].map((g) => (
          <g key={g}>
            <text x="0" y={y(g) + 4}>
              {g}
            </text>
            <path
              d={"M36 " + y(g) + "H" + (width - 18)}
              stroke="#385057"
              strokeDasharray="3 5"
            />
          </g>
        ))}
        {Array.from({ length: ticks + 1 }, (_, i) =>
          v.length === 288
            ? Math.min(287, (i * 288) / ticks)
            : Math.round((i * (v.length - 1)) / ticks),
        ).map((i) => (
          <text key={i} x={x(i)} y="247" textAnchor="middle">
            {clock(start + i)}
          </text>
        ))}
        {events.map((i) => (
          <g key={i}>
            <path
              d={"M" + x(i) + " 22V224"}
              stroke="#d6b777"
              opacity=".45"
              strokeDasharray="4 5"
            />
            <text
              x={x(i)}
              y={15}
              textAnchor="middle"
              style={{ fill: "#ffce87" }}
            >
              ◆
            </text>
          </g>
        ))}
        <polyline
          fill="none"
          stroke="#84edcf"
          strokeWidth="2.4"
          strokeLinejoin="round"
          points={line(v.slice(0, end + 1))}
        />
        {cut != null && (
          <>
            <path d={"M" + x(cut) + " 12V224"} stroke="#e0caab" />
            <polyline
              fill="none"
              stroke="#ffc477"
              strokeWidth="2.5"
              strokeDasharray="6 4"
              points={line(projection, cut)}
            />
          </>
        )}
        <path d={"M" + x(idx) + " 21V224"} stroke="#fff" opacity=".35" />
        <circle cx={x(idx)} cy={y(v[idx])} r={4} fill="white" />
      </svg>
    </div>
  );
}
function Scores({ v }) {
  const [h, horizon] = useState(30);
  const n = h / 5;
  const targets = v.slice(3 + n);
  const scores = [
    ["Last reading", mean(targets.map((g, i) => Math.abs(g - v[i + 3])))],
    [
      "Damped trend",
      mean(targets.map((g, i) => Math.abs(g - predict(v, i + 3, n)))),
    ],
  ];
  return (
    <section className="panel">
      <b>Forecast history · 14 days</b>
      <h2>How far off were the estimates?</h2>
      <p>
        Mean absolute error in mg/dL. Smaller values mean closer estimates on
        these synthetic readings.
      </p>
      {[15, 30, 60].map((m) => (
        <button key={m} aria-pressed={h === m} onClick={() => horizon(m)}>
          {m} min
        </button>
      ))}
      {scores.map(([label, error]) => (
        <div key={label} className="score">
          {label}
          <output>{error.toFixed(1)} mg/dL</output>
          <div>
            <i
              style={{
                width:
                  (error / Math.max(50, ...scores.map((s) => s[1]))) * 100 +
                  "%",
              }}
            />
          </div>
        </div>
      ))}
      <p>
        {targets.length.toLocaleString()} paired forecasts · Both methods use
        the same five-minute starting points. Overlapping windows share
        readings.
      </p>
      <p>
        These demonstration methods hold the last value steady or extend the
        preceding 15-minute slope with decreasing weight. Estimates are bounded
        at 40 and 310 mg/dL. They do not evaluate the production models.
      </p>
    </section>
  );
}
function Intelligence({
  data,
  date,
  dates: dates2,
  page,
  choose,
  meal,
  setMeal,
}) {
  const [reveal, show] = useState(false);
  const [tick, seek] = useState(162);
  const [playing, play] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => seek((t) => (t === 287 ? 72 : t + 1)), 800);
    return () => clearInterval(timer);
  }, [playing]);
  const all = data.entries.slice().reverse();
  const v = all.map((e) => e.sgv);
  const offset = dates2.indexOf(date) * 288;
  const day = v.slice(offset, offset + 288);
  const meals = data.treatments
    .filter((t) => t.carbs && t.carbs > 0)
    .reverse()
    .map((t) => {
      const i = Math.floor((t.mills - all[0].date) / 3e5);
      return { i, carbs: t.carbs, at: i % 288 };
    })
    .filter((m) => m.i >= 0 && m.i + 24 < v.length);
  const list = meals.filter((m) => m.i >= offset && m.i < offset + 288);
  const current = list[meal] || list[0];
  function links() {
    return (
      <div className="meals">
        {list.map((m, i) => (
          <a
            key={m.i}
            aria-current={page === "replay" && current === m}
            href="#intelligence/replay"
            onClick={() => {
              setMeal(i);
              show(false);
            }}
          >
            {clock(m.at)} · {m.carbs} g <span>↗</span>
          </a>
        ))}
      </div>
    );
  }
  if (page === "models") return <Scores v={v} />;
  if (page === "replay") {
    const i = current.i;
    return (
      <section className="panel">
        <b>Meal episodes · choose a start</b>
        {links()}
        <h2>
          {current.carbs} g at {clock(current.at)} · {v[i]} mg/dL
        </h2>
        <p>
          The gold vertical line marks the last reading before the meal. The
          estimate uses only the previous 15 minutes, with no knowledge of the
          meal. Times round down to five minutes.
        </p>
        <Chart
          v={v.slice(i - 12, i + 25)}
          start={current.at - 12}
          cut={12}
          observed={reveal}
        />
        <button onClick={() => show(!reveal)}>
          {reveal ? "Hide outcome" : "Reveal next 2 hours"}
        </button>
        {reveal && (
          <div className="metrics">
            <div>
              30 min estimate<strong>{predict(v, i, 6)} mg/dL</strong>
            </div>
            <div>
              30 min observed<strong>{v[i + 6]} mg/dL</strong>
            </div>
            <div>
              Two-hour peak
              <strong>{Math.max(...v.slice(i + 1, i + 25))} mg/dL</strong>
            </div>
          </div>
        )}
      </section>
    );
  }
  if (page === "live")
    return (
      <section className="panel">
        <b>Simulated stream · {clock(tick)} ET</b>
        <h2>{day[tick]} mg/dL</h2>
        <Chart v={day.slice(tick - 72, tick + 1)} start={tick - 72} />
        <div className="tools">
          <button onClick={() => play(!playing)}>
            {playing ? "Pause" : "Play readings"}
          </button>
          <input
            aria-label="Simulated time"
            type="range"
            min={72}
            max={287}
            value={tick}
            onChange={(e) => seek(+e.target.value)}
          />
        </div>
        <p>
          Last six hours · Playback advances five minutes per step and loops at
          midnight. No live sensor.
        </p>
      </section>
    );
  if (page === "patterns")
    return (
      <section className="panel">
        <b>June 1–14 · 3-hour blocks</b>
        <h2>When was glucose in range?</h2>
        <p>
          Percent of readings from 70 to 180 mg/dL. Each cell contains 36
          readings, starting at the hour shown. Select a date to open its day
          chart.
        </p>
        <div className="matrix">
          <div>
            <b>ET</b>
            {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => (
              <span key={h}>{pad(h)}</span>
            ))}
          </div>
          {dates2.map((d, i) => (
            <a href="#day" key={d} onClick={() => choose(d)}>
              <b>Jun {i + 1}</b>
              {Array.from({ length: 8 }, (_, j) => {
                const start = i * 288 + j * 36,
                  block = v.slice(start, start + 36),
                  p = pct(block, inRange);
                return (
                  <span
                    key={j}
                    style={{
                      background: !block.length
                        ? "#333"
                        : p >= 90
                          ? "#75d6be"
                          : p >= 70
                            ? "#478f82"
                            : p >= 50
                              ? "#305e60"
                              : "#25353d",
                      color: p >= 70 ? "#061817" : "white",
                    }}
                  >
                    {block.length ? p : "\u2014"}
                  </span>
                );
              })}
            </a>
          ))}
        </div>
        <p>
          Lighter cells indicate more readings in range. A dash means missing
          data.
        </p>
      </section>
    );
  if (page === "lab")
    return (
      <section className="panel">
        <b>Meal history · June 1–14</b>
        <h2>How did glucose change after meals?</h2>
        <p>
          Each link compares glucose at the meal with a reading two hours later.
          Select an episode to replay it. Meals can overlap, so the change
          cannot be attributed to food alone.
        </p>
        {["Morning", "Midday", "Evening"].map((label) => {
          const group = meals.filter((m) => period(m.at) === label);
          const delta = mean(group.map((m) => v[m.i + 24] - v[m.i]));
          return (
            <div key={label}>
              <h3>
                {label} · {group.length} meals · mean {delta > 0 ? "+" : ""}
                {delta.toFixed(1)} mg/dL
              </h3>
              <div className="meals">
                {group.map((m) => (
                  <a
                    key={m.i}
                    href="#intelligence/replay"
                    onClick={() => {
                      const d = Math.floor(m.i / 288);
                      choose(dates2[d]);
                      setMeal(
                        meals
                          .filter((x) => Math.floor(x.i / 288) === d)
                          .indexOf(m),
                      );
                    }}
                  >
                    Jun {Math.floor(m.i / 288) + 1} · {clock(m.at)}　{v[m.i]} →{" "}
                    {v[m.i + 24]}
                  </a>
                ))}
              </div>
            </div>
          );
        })}
      </section>
    );
  if (page === "data")
    return (
      <section className="panel">
        <b>Data coverage · June 1–14</b>
        <h2>One fictional fortnight</h2>
        <div className="metrics">
          <div>
            Five-minute readings<strong>{v.length} / 4032</strong>
          </div>
          <div>
            Meals and snacks<strong>{meals.length}</strong>
          </div>
          <div>
            Days<strong>14</strong>
          </div>
        </div>
        <p>
          The browser generates meal times, pump events and glucose values from
          scratch. Different meal responses, slow shifts, dips and sensor noise
          make each day distinct. All pages use this same simulation until you
          refresh or choose a new fortnight.
        </p>
        <p>
          Live replays simulated readings. Models and Replay use simple trend
          examples. The three bolus images are separate fixed examples. No
          personal records, server connection, pump control or treatment
          recommendations.
        </p>
      </section>
    );
  return (
    <>
      <div className="metrics">
        <div>
          In range · 70–180 mg/dL<strong>{pct(day, inRange)}%</strong>
        </div>
        <div>
          Mean glucose<strong>{Math.round(mean(day))} mg/dL</strong>
        </div>
        <div>
          Below 70 mg/dL<strong>{pct(day, (n) => n < 70)}%</strong>
        </div>
        <div>
          Above 180 mg/dL<strong>{pct(day, (n) => n > 180)}%</strong>
        </div>
      </div>
      <section className="panel">
        <div className="heading">
          <h2>Glucose through the day</h2>
          <a href="#day">Full day chart ↗</a>
        </div>
        <Chart v={day} events={list.map((m) => m.at)} />
        <p>
          Shading marks 70–180 mg/dL. Touch or hover to inspect any of the{" "}
          {day.length} readings.
        </p>
        <b>Replay a meal</b>
        {links()}
      </section>
      <div className="cards">
        {[
          ["Patterns", "Compare all 14 days"],
          ["Models", "Compare forecast errors"],
          ["Bolus screens", "Review three iOS examples"],
        ].map(([title, caption]) => (
          <a
            key={title}
            href={
              title === "Bolus screens"
                ? "#bolus"
                : "#intelligence/" + title.toLowerCase()
            }
          >
            <b>{title} ↗</b>
            <div>{caption}</div>
          </a>
        ))}
      </div>
    </>
  );
}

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

// src/lib/demo-data.ts
var FIVE_MIN_MS = 5 * 6e4;
var HOUR_MS = 60 * 6e4;
var DAY_MS = 24 * HOUR_MS;
var WINDOW_DAYS = 14;
var POINTS = WINDOW_DAYS * (DAY_MS / FIVE_MIN_MS);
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
function roundTo(v, step) {
  return Math.round(v / step) * step;
}
function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
function iso(ms) {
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
  const x = minutesSince / tp;
  return x * Math.exp(1 - x);
}
function buildDataset(seed, anchorMs) {
  const rng = mulberry32(seed);
  const startMs = anchorMs - (POINTS - 1) * FIVE_MIN_MS;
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
    startDate: iso(windowStartDay - 30 * DAY_MS),
    created_at: iso(windowStartDay - 30 * DAY_MS),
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
  for (let day = -1; day <= dayCount; day++) {
    const dayStart = windowStartDay + day * DAY_MS;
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
    if (day >= 0 && day % 3 === 0) {
      const atMs = dayStart + Math.round(rand(rng, 8, 10) * HOUR_MS);
      if (atMs >= startMs && atMs <= anchorMs) siteChanges.push(atMs);
    }
    if (day >= 0 && day % 10 === 0) {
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
    const t = startMs + i * FIVE_MIN_MS;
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
    const t = startMs + i * FIVE_MIN_MS;
    const sgv = chronoValues[i];
    const delta = i === 0 ? null : sgv - chronoValues[i - 1];
    const { direction, trend } = directionFromDelta(delta);
    chronoEntries[i] = {
      _id: `demo${t.toString(16)}`,
      sgv,
      date: t,
      dateString: iso(t),
      direction,
      trend,
      device: "demo-cgm",
      type: "sgv",
      mills: t,
      delta,
    };
  }
  function sgvNear(ms) {
    const idx = clamp(Math.round((ms - startMs) / FIVE_MIN_MS), 0, POINTS - 1);
    return chronoValues[idx];
  }
  const treatments = [];
  const ENTERED_BY = "Pump (tconnectsync)";
  for (const meal of meals) {
    treatments.push({
      _id: `demo-meal-${meal.atMs}`,
      eventType: "Combo Bolus",
      created_at: iso(meal.atMs),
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
      created_at: iso(corr.atMs),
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
      created_at: iso(atMs),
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
      created_at: iso(atMs),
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
      created_at: iso(t),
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
    serverTime: iso(anchorMs),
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
    created_at: iso(pumpStateAt),
    mills: pumpStateAt,
    pump: {
      clock: iso(pumpStateAt),
      iob: {
        iob: round1(iob),
        timestamp: iso(pumpStateAt),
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

// src/lib/prediction/physiological-model.ts
var FIVE_MIN_MS2 = 5 * 6e4;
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
function dayBounds(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const epoch = Date.parse(day + "T00:00:00Z");
  if (!Number.isFinite(epoch) || iso2(epoch).slice(0, 10) !== day) return null;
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
var iso2 = (ms) => new Date(ms).toISOString();
function atLocalHour(midnight, hour) {
  let t = midnight + hour * HOUR;
  while (localHour(t) > hour) t -= HOUR;
  while (localHour(t) < hour) t += HOUR;
  return t;
}
function trendDayBounds(date, startHour = 0) {
  const bounds = dayBounds(date);
  if (!bounds || !startHour) return bounds;
  return [atLocalHour(bounds[0], startHour), atLocalHour(bounds[1], startHour)];
}
function trendDateKey(now2, startHour = 0) {
  const key = localDateKey(now2);
  if (!startHour || localHour(now2) >= startHour) return key;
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
    .filter((x) => Number.isFinite(x.ms))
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
        t: iso2(ms),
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
        t: iso2(ms),
        ms,
        type: "site_change",
        label: "Site change",
      });
    else if (type === "Basal Suspension")
      out.events.push({
        t: iso2(ms),
        ms,
        type: "suspend",
        label: "Pump suspended",
      });
    else if (type === "Basal Resume")
      out.events.push({
        t: iso2(ms),
        ms,
        type: "resume",
        label: "Pump resumed",
      });
    else if (type === "Sensor Start")
      out.events.push({
        t: iso2(ms),
        ms,
        type: "sensor_start",
        label: "Sensor started",
      });
    else if (type === "Sleep" || type === "Exercise") {
      const text = `${t.reason ?? ""} ${t.notes ?? ""}`;
      const open = /Not Ended/i.test(text);
      const end = open ? null : ms + Math.max(0, t.duration ?? 0) * MIN;
      out.modes.push({
        kind: type === "Sleep" ? "sleep" : "exercise",
        ms,
        end,
        start: iso2(ms),
        endIso: end === null ? null : iso2(end),
      });
    } else if (type === "Alarm")
      out.events.push({
        t: iso2(ms),
        ms,
        type: "alarm",
        label: (t.notes || t.reason || "Pump alarm").toString(),
      });
    else if (type === "CGM Alert")
      out.events.push({
        t: iso2(ms),
        ms,
        type: "cgm_alert",
        label: (t.reason || t.notes || "CGM alert").toString(),
      });
    else if (type === "Insulin Change")
      out.events.push({
        t: iso2(ms),
        ms,
        type: "cartridge",
        label: (t.notes || t.reason || "Cartridge filled").toString(),
      });
    else if (type === "BG Check")
      out.events.push({
        t: iso2(ms),
        ms,
        type: "fingerstick",
        label: t.glucose ? `Fingerstick ${t.glucose}` : "Fingerstick",
      });
    else if (type === "Sensor Stop")
      out.events.push({
        t: iso2(ms),
        ms,
        type: "sensor_stop",
        label: "Sensor stopped",
      });
    else if (
      (t.carbs ?? 0) > 0 &&
      !/tconnectsync/i.test(t.enteredBy ?? "") &&
      !t.bridge
    ) {
      out.loggedCarbs.push({ t: iso2(ms), ms, grams: t.carbs });
    }
  }
  return out;
}
function basalMinutes(c, start, end) {
  const n = Math.max(0, Math.ceil((end - start) / MIN));
  const rate = new Float64Array(n).fill(NaN);
  const reason = new Array(n).fill("");
  const suspended = new Uint8Array(n);
  const idx = (ms) => Math.round((ms - start) / MIN);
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
  return { start, rate, reason, suspended };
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
      cur.end = iso2(t0 + MIN);
    } else {
      cur = {
        start: iso2(t0),
        end: iso2(t0 + MIN),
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
      (x) =>
        Number.isFinite(x.ms) &&
        ((x.t.insulin ?? 0) > 0 || x.t.eventType === "Temp Basal"),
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
function buildTrendDay(input) {
  const startHour = input.dayStartHour ?? 0;
  const bounds = trendDayBounds(input.date, startHour);
  if (!bounds) return null;
  const start = bounds[0];
  const end = Math.min(bounds[1], input.now);
  const c = classifyTreatments(input.treatments);
  const inDay = (ms) => ms >= start && ms < end;
  const glucose = input.readings
    .filter(
      (r) =>
        typeof r.sgv === "number" &&
        r.date >= start &&
        r.date < bounds[1] &&
        r.date <= end,
    )
    .sort((a, b) => a.date - b.date)
    .map((r) => ({ t: iso2(r.date), mgdl: r.sgv }));
  const boluses = c.boluses
    .filter((b) => inDay(b.ms))
    .map(({ ms: _ms, ...b }) => b);
  const loggedCarbs = c.loggedCarbs
    .filter((x) => inDay(x.ms))
    .map(({ ms: _ms, ...x }) => x);
  const events = c.events
    .filter((e) => inDay(e.ms))
    .map(({ ms: _ms, ...e }) => e);
  const bm = basalMinutes(c, start, end);
  let basalUnits = 0;
  for (const r of bm.rate) if (!Number.isNaN(r)) basalUnits += r / 60;
  const iob = iobSeries(
    input.treatments,
    input.profile,
    start,
    end,
    5 * MIN,
  ).map((p) => ({ t: iso2(p.ms), units: p.units }));
  const inRange2 = glucose.filter(
    (g) => g.mgdl >= GLUCOSE_RANGES.LOW && g.mgdl <= GLUCOSE_RANGES.TARGET_HIGH,
  ).length;
  const mean2 = glucose.reduce((s, g) => s + g.mgdl, 0);
  const carbsGrams =
    boluses.reduce((s, b) => s + (b.carbs ?? 0), 0) +
    loggedCarbs.reduce((s, x) => s + x.grams, 0);
  const cycle = (input.controlIq ?? []).filter(
    (r) => r.ms >= start && r.ms <= end,
  );
  const cycleIob = cycle
    .filter((r) => r.netIobUnits !== void 0)
    .map((r) => ({ t: iso2(r.ms), units: r.netIobUnits }));
  const cyclePred = cycle
    .filter((r) => r.predictedMgdl !== void 0)
    .map((r) => ({ t: iso2(r.ms), predictedMgdl: r.predictedMgdl }));
  const modes = c.modes
    .filter((m) => m.ms < end && (m.end ?? Infinity) > start)
    .map((m) => ({ kind: m.kind, start: m.start, end: m.endIso }));
  return {
    date: input.date,
    start: iso2(start),
    end: iso2(end),
    generatedAt: iso2(input.now),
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
          return ms >= start && ms <= end;
        }),
    ...(modes.length ? { modes } : {}),
    ...(cyclePred.length ? { controlIq: cyclePred } : {}),
    events,
    summary: {
      readings: glucose.length,
      inRangePct: glucose.length
        ? round((inRange2 / glucose.length) * 100, 1)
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

// src/lib/chart-series.ts
function runs(points, time, limit) {
  const groups = [];
  points.forEach((p, i) => {
    if (!i || time(p) - time(points[i - 1]) > limit) groups.push([]);
    groups[groups.length - 1].push(p);
  });
  return groups;
}

// src/components/trends/DayChart.tsx
import { useMemo, useRef as useRef2, useState as useState2 } from "react";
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
function shiftDate(key, days) {
  return new Date(Date.parse(key + "T00:00:00Z") + days * 864e5)
    .toISOString()
    .slice(0, 10);
}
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
  const parts = [];
  if (units && units > 0) parts.push(`${units.toFixed(1)} U`);
  if (carbs && carbs > 0) parts.push(`${Math.round(carbs)} g`);
  return parts.join(" \xB7 ");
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
function nearest(rows, ms, at, maxGapMs) {
  let best = null,
    bestD = Infinity;
  for (const r of rows) {
    const d = Math.abs(at(r) - ms);
    if (d < bestD) {
      best = r;
      bestD = d;
    }
  }
  return bestD <= maxGapMs ? best : null;
}
function Chart2({ day, width, showControlIq }) {
  const [hover, setHover] = useState2(null);
  const wrap = useRef2(null);
  const inner = Math.max(100, width - M.left - M.right);
  const t0 = Date.parse(day.start);
  const lastForecast = day.forecast?.length
    ? Date.parse(day.forecast[day.forecast.length - 1].t)
    : 0;
  const t1 = Math.max(Date.parse(day.end), lastForecast);
  const x = useMemo(() => linear(t0, t1, 0, inner), [t0, t1, inner]);
  const yTop = LANE_H + EVENT_H;
  const gMax = Math.max(
    250,
    ...(showControlIq ? (day.controlIq ?? []).map((c) => c.predictedMgdl) : []),
    ...day.glucose.map((g) => g.mgdl),
    ...(day.forecast ?? []).map((f) => f.high),
  );
  const yG = linear(40, Math.ceil(gMax / 50) * 50, GLUCOSE_H, 0);
  const basalTop = yTop + GLUCOSE_H + GAP;
  const bMax = Math.max(1.5, ...day.basal.map((b) => b.rate)) * 1.15;
  const yB = linear(0, bMax, BASAL_H, 0);
  const iobTop = basalTop + BASAL_H + GAP;
  const iMax =
    Math.max(
      1,
      ...day.iob.map((p) => p.units),
      ...day.pumpIob.map((p) => p.units),
    ) * 1.15;
  const yI = linear(0, iMax, IOB_H, 0);
  const gTimes = useMemo(
    () => day.glucose.map((g) => ({ ms: Date.parse(g.t), v: g.mgdl })),
    [day.glucose],
  );
  const iobTimes = useMemo(() => {
    const spans = day.basal.map((b) => [
      Date.parse(b.start),
      Date.parse(b.end),
    ]);
    return day.iob
      .map((p) => ({ ms: Date.parse(p.t), v: p.units }))
      .filter((p) => spans.some(([a, b]) => p.ms >= a && p.ms < b));
  }, [day]);
  const pumpTimes = useMemo(
    () => day.pumpIob.map((p) => ({ ms: Date.parse(p.t), v: p.units })),
    [day.pumpIob],
  );
  const fTimes = useMemo(
    () => (day.forecast ?? []).map((f) => ({ ms: Date.parse(f.t), ...f })),
    [day.forecast],
  );
  const labels = useMemo(() => {
    const merged = mergeMarkers(
      day.boluses.map((b) => ({
        id: b.t + b.kind,
        ms: Date.parse(b.t),
        units: b.units,
        carbs: b.carbs,
      })),
      day.loggedCarbs.map((c) => ({
        id: "logged" + c.t,
        ms: Date.parse(c.t),
        grams: c.grams,
      })),
    );
    const items = merged
      .map((m) => ({
        id: m.id,
        x: x(m.ms),
        text: markerText(m.units, m.carbs),
        units: m.units,
        carbs: m.carbs,
      }))
      .filter((it) => it.text);
    return placeLabels(items, { minX: 0, maxX: inner, maxRows: LABEL_ROWS });
  }, [day.boluses, day.loggedCarbs, x, inner]);
  const eventLabels = useMemo(
    () =>
      placeLabels(
        day.events
          .filter(
            (e) => e.type === "site_change" || e.type.startsWith("sensor"),
          )
          .map((e, i) => ({
            id: String(i),
            x: x(Date.parse(e.t)) + 7 + labelWidth(e.label) / 2,
            text: e.label,
          })),
        { minX: 0, maxX: inner, maxRows: 1, gap: 6 },
      ),
    [day.events, x, inner],
  );
  const maxUnits = Math.max(1, ...day.boluses.map((b) => b.units));
  const ticks = [];
  for (let t = t0; t <= t1 + 1; t += (width < 530 ? 6 : 3) * 36e5)
    ticks.push(t);
  const line = (rows, y) =>
    rows
      .map(
        (r, i) =>
          `${i && r.ms - rows[i - 1].ms <= 45e4 ? "L" : "M"}${x(r.ms).toFixed(1)},${y(r.v).toFixed(1)}`,
      )
      .join("");
  const onMove = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    setHover(Math.min(t1, Math.max(t0, x.invert(px))));
  };
  let tip = null;
  if (hover !== null) {
    const g = nearest(gTimes, hover, (r) => r.ms, 8 * 6e4);
    const f = nearest(fTimes, hover, (r) => r.ms, 4 * 6e4);
    const seg = day.basal.find(
      (b) => hover >= Date.parse(b.start) && hover < Date.parse(b.end),
    );
    const iob = nearest(iobTimes, hover, (r) => r.ms, 6 * 6e4);
    const cq = showControlIq
      ? nearest(
          (day.controlIq ?? []).map((c) => ({
            ms: Date.parse(c.t),
            v: c.predictedMgdl,
          })),
          hover,
          (r) => r.ms,
          8 * 6e4,
        )
      : null;
    const pump = nearest(pumpTimes, hover, (r) => r.ms, 8 * 6e4);
    const near = day.boluses.filter(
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
    tip = { left: M.left + x(hover), rows };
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
          {day.boluses.map((b) => {
            const h = Math.max(4, (b.units / maxUnits) * (MARKER_ZONE - 4));
            return (
              <rect
                key={b.t + b.kind}
                x={x(Date.parse(b.t)) - 3}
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
            ...day.boluses.filter((b) => b.carbs),
            ...day.loggedCarbs.map((c) => ({ t: c.t, carbs: c.grams })),
          ].map((c) => {
            const r = Math.max(4, Math.min(10, Math.sqrt(c.carbs ?? 0) * 1.6));
            return (
              <circle
                key={"c" + c.t}
                cx={x(Date.parse(c.t))}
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
          {(day.modes ?? []).map((m) => {
            const a = Math.max(t0, Date.parse(m.start)),
              b = Math.min(t1, m.end ? Date.parse(m.end) : Date.parse(day.end));
            if (!(b > a)) return null;
            return (
              <rect
                key={m.kind + m.start}
                x={x(a)}
                y={yTop}
                width={x(b) - x(a)}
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
          {day.events.map((e, i) => {
            const st = EVENT_STYLE[e.type];
            const ex = x(Date.parse(e.t));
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
                    d={`${fTimes2.map((f, i) => `${i ? "L" : "M"}${x(f.ms)},${yG(f.high)}`).join("")}${[
                      ...fTimes2,
                    ]
                      .reverse()
                      .map((f) => `L${x(f.ms)},${yG(f.low)}`)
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
              (day.controlIq ?? []).map((c) => (
                <circle
                  key={c.t}
                  cx={x(Date.parse(c.t))}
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
                cx={x(g.ms)}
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
            {day.basal.map((b) => {
              const bx = x(Date.parse(b.start)),
                bw = Math.max(0.5, x(Date.parse(b.end)) - bx);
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
                d={`${line(iobTimes2, yI)}L${x(iobTimes2[iobTimes2.length - 1]?.ms ?? t0)},${IOB_H}L${x(iobTimes2[0]?.ms ?? t0)},${IOB_H}Z`}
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
                cx={x(p.ms)}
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
                x1={x(t)}
                x2={x(t)}
                y1={yTop}
                y2={iobTop + IOB_H}
                stroke="var(--grid-line)"
                strokeWidth={0.5}
                opacity={0.6}
              />
              <text
                x={x(t)}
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
              x1={x(hover)}
              x2={x(hover)}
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
function DayChart({ day, showControlIq = false }) {
  return (
    <div style={{ height: TOTAL_H }}>
      <ParentSize debounceTime={50}>
        {({ width }) =>
          width > 0 ? (
            <Chart2 day={day} width={width} showControlIq={showControlIq} />
          ) : null
        }
      </ParentSize>
    </div>
  );
}

// src/components/trends/DayReport.tsx
function DayReport({ day }) {
  const s = day.summary;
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
            {day.boluses.length || day.loggedCarbs.length
              ? s.carbsGrams + " g"
              : "\u2014"}
          </strong>
        </div>
      </div>
      <p>Glucose in mg/dL · Eastern time · Range uses recorded readings only</p>
      <div style={{ overflowX: "auto" }}>
        <div style={{ minWidth: 275 }}>
          <DayChart day={day} />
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
var now = Date.parse("2025-06-14T23:55:00-04:00");
var today = trendDateKey(now);
var dates = Array.from({ length: 14 }, (_, i) => shiftDate(today, i - 13));
function generate() {
  return buildDataset(crypto.getRandomValues(new Uint32Array(1))[0], now);
}
function route() {
  return location.hash.slice(1).replace("intelligence/", "") || "today";
}
function Demo() {
  const [data, replace] = useState3(generate);
  const [generation, increment] = useState3(0);
  const [date, select] = useState3(today);
  const [page, go] = useState3(route);
  const [meal, setMeal] = useState3(0);
  const choose = (d) => {
    select(d);
    setMeal(0);
  };
  useEffect2(() => {
    const change = () => {
      go(route());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const intelligence = page !== "day" && page !== "bolus";
  const day = buildTrendDay({
    date,
    now,
    readings: data.entries,
    treatments: data.treatments,
    profile: data.profile,
    forecast: null,
    forecastUnavailableReason: "Demo",
    pumpIob: [],
  });
  return (
    <main className="dayview">
      <header>
        <a className="brand" href="#intelligence/today">
          <svg width="34" height="34" viewBox="0 0 36 36" aria-hidden>
            <rect width="36" height="36" rx="12" fill="#88ecce" />
            <path
              d="M6 19h6l4-9 5 16 4-10 2 3h3"
              stroke="#102823"
              fill="none"
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
          </svg>
          ClearSugar <span>2</span>
        </a>
        <nav aria-label="Demo">
          <a href="#intelligence/today" aria-current={intelligence}>
            Intelligence
          </a>
          <a href="#day" aria-current={page === "day"}>
            Day chart
          </a>
          <a href="#bolus" aria-current={page === "bolus"}>
            Bolus screens
          </a>
        </nav>
        <small>Synthetic demo</small>
      </header>
      {intelligence && (
        <nav className="tabs" aria-label="Intelligence">
          {pages.map((p) => (
            <a
              key={p}
              href={"#intelligence/" + p.toLowerCase()}
              aria-current={p.toLowerCase() === page}
            >
              {p}
            </a>
          ))}
        </nav>
      )}
      {page === "bolus" ? (
        <ReviewGallery />
      ) : (
        <>
          <div className="heading">
            <div>
              <b>
                {intelligence ? "Intelligence" : "Trends"} / Simulated time · ET
              </b>
              <h1>
                {page === "day"
                  ? "Day chart"
                  : pages.find((p) => p.toLowerCase() === page) || "Today"}
              </h1>
            </div>
            <div className="tools">
              {["day", "today", "live", "replay"].includes(page) && (
                <select
                  aria-label="Review date"
                  value={date}
                  onChange={(e) => choose(e.target.value)}
                >
                  {dates.map((d) => (
                    <option key={d} value={d}>
                      Jun {Number(d.slice(-2))}, 2025
                      {d === today ? " \xB7 Today" : ""}
                    </option>
                  ))}
                </select>
              )}
              <button
                onClick={() => {
                  replace(generate());
                  increment((n) => n + 1);
                  setMeal(0);
                }}
              >
                ↻ New fortnight
              </button>
            </div>
          </div>
          {page === "day" ? (
            <DayReport day={day} />
          ) : (
            <Intelligence
              key={page + date + generation}
              {...{ data, date, dates, choose, page, meal, setMeal }}
            />
          )}
        </>
      )}
      <footer>
        Simulated records only · June 1–14, 2025 · Eastern time · No device
        connection or treatment advice
      </footer>
    </main>
  );
}
createRoot(document.getElementById("app")).render(<Demo />);
