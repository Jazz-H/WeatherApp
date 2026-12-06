import type { NextApiRequest, NextApiResponse } from "next";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import {
  RecommendationSchema,
  type Recommendation,
} from "../../models/recommendationSchema";
import {
  buildPromptPayload,
  recommendationCacheKey,
} from "../../models/forecastToPrompt";
import { fetchForecast } from "../../services/openMeteo";
import { reverseGeocode } from "../../services/reverseGeocode";
import type { ForecastClock } from "../../models/localTime";
import type { GeoLocation, Units } from "../../models/weather";

// This route runs server-side ONLY and is the single place the Claude API key
// is used. It must never be exposed to the browser.

// Exported so the model-comparison test prompts both models identically —
// a copy would drift and make the comparison meaningless.
export const SYSTEM_PROMPT =
  "You turn raw weather forecast data into a short, friendly recommendation about " +
  "what the user can do today. Be specific and decisive. Recommend what to wear and " +
  "which activities are good, ok, or worth skipping, and the best time window. " +
  "Never just restate the raw numbers — translate them into a decision. " +
  "Suggest 3-4 common activities (e.g. Run, Bike, Walk the dog, Wash the car). " +
  "Keep the headline under ~10 words. " +
  "bestWindow must be a SHORT time phrase only, like '6-8pm' or 'after 9pm' or null — " +
  "never a full sentence or a date.";

// In-memory cache keyed by lat,lon,units and the location's current hour. Per
// the brief this avoids re-calling the model on every refresh. It's
// per-instance and resets on cold starts — fine for a portfolio demo; swap for
// Vercel KV/Redis to make durable.
const cache = new Map<string, Recommendation>();
const MAX_CACHE_ENTRIES = 500;

// The key needs the location's hour, which only its forecast tells us. Each
// forecast fetched teaches this instance the place's clock (its IANA zone and
// offset), so later requests there can be keyed, and served from the cache,
// before any upstream call. Same size limit and lifetime as the cache.
const clocks = new Map<string, ForecastClock>();

function placeKey(latitude: number, longitude: number): string {
  return `${latitude.toFixed(2)},${longitude.toFixed(2)}`;
}

function rememberClock(place: string, clock: ForecastClock) {
  clocks.delete(place);
  if (clocks.size >= MAX_CACHE_ENTRIES) {
    clocks.delete(clocks.keys().next().value as string);
  }
  clocks.set(place, clock);
}

// Daily call cap — bounds cost no matter the traffic. Best-effort per warm
// instance. Configurable via env.
const MAX_CALLS_PER_DAY = Number(process.env.MAX_AI_CALLS_PER_DAY ?? 500);
let callsToday = 0;
let callWindow = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

function capReached(res: NextApiResponse) {
  return res
    .status(429)
    .json({ error: "Daily recommendation limit reached. Try again later." });
}

function withinDailyCap(): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== callWindow) {
    callWindow = today;
    callsToday = 0;
  }
  return callsToday < MAX_CALLS_PER_DAY;
}

type SummarizeBody = {
  latitude?: number;
  longitude?: number;
  units?: Units;
};

// The forecast is fetched here rather than accepted from the caller. The route
// used to take a `payload` from the browser and interpolate it straight into
// the prompt, which made the request body prompt input and meant the cache key
// had to carry a hash of it to stay honest. Deriving it from the coordinates
// closes that and makes location + units + hour a complete key on its own.
// It also returns the forecast's clock, which the cache key needs.
// Exported for its unit test: the upstream calls it makes cannot run in CI,
// so the branching is covered with those two modules mocked.
export async function buildPayloadFor(
  latitude: number,
  longitude: number,
  units: Units,
  now: Date = new Date(),
) {
  // A failed reverse geocode costs the place name in the prompt, nothing more,
  // so it should not lose the recommendation.
  let location: GeoLocation;
  try {
    location = await reverseGeocode(latitude, longitude);
  } catch {
    location = { name: "", country: "", latitude, longitude };
  }
  const forecast = await fetchForecast(location, units);
  const clock: ForecastClock = {
    utcOffsetSeconds: forecast.utcOffsetSeconds,
    timeZone: forecast.timeZone,
  };
  return { payload: buildPromptPayload(forecast, now), clock };
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { latitude, longitude, units } = req.body as SummarizeBody;
  if (
    typeof latitude !== "number" ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    typeof longitude !== "number" ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    return res.status(400).json({ error: "Invalid coordinates" });
  }
  if (units !== "imperial" && units !== "metric") {
    return res.status(400).json({ error: "Invalid units" });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    // Graceful degradation: the UI still shows the forecast without the hero.
    return res
      .status(503)
      .json({ error: "AI recommendations are not configured." });
  }

  // One clock reading for both the key and the prompt's window, so the
  // recommendation cached under a key was made for that key's hour.
  const now = new Date();
  const place = placeKey(latitude, longitude);
  const serveCached = (key: string) => {
    const cached = cache.get(key);
    if (!cached) return false;
    // Promote to tail so this entry is treated as most-recently-used.
    cache.delete(key);
    cache.set(key, cached);
    res.setHeader("X-Cache", "HIT");
    res.status(200).json({ recommendation: cached, cached: true });
    return true;
  };

  const knownClock = clocks.get(place);
  if (
    knownClock &&
    serveCached(
      recommendationCacheKey(latitude, longitude, units, now, knownClock),
    )
  ) {
    return;
  }

  if (!withinDailyCap()) return capReached(res);

  try {
    const { payload, clock } = await buildPayloadFor(
      latitude,
      longitude,
      units,
      now,
    );
    rememberClock(place, clock);
    // Keyed by the forecast's own clock, which wins over the remembered one.
    const key = recommendationCacheKey(latitude, longitude, units, now, clock);
    // A place whose clock this instance had forgotten can still have an
    // entry: serve it rather than paying for the same plan twice.
    if (!knownClock && serveCached(key)) return;

    const client = new Anthropic();
    const response = await client.messages.parse({
      model: "claude-haiku-4-5",
      max_tokens: 512,
      system: SYSTEM_PROMPT,
      messages: [
        { role: "user", content: `Forecast JSON:\n${JSON.stringify(payload)}` },
      ],
      output_config: { format: zodOutputFormat(RecommendationSchema) },
    });

    const recommendation = response.parsed_output;
    if (!recommendation) {
      return res
        .status(502)
        .json({ error: "The model did not return a recommendation." });
    }

    callsToday += 1;
    if (cache.size >= MAX_CACHE_ENTRIES) {
      cache.delete(cache.keys().next().value as string);
    }
    cache.set(key, recommendation);

    res.setHeader("X-Cache", "MISS");
    return res.status(200).json({ recommendation, cached: false });
  } catch (err) {
    console.error("summarize error:", err);
    return res
      .status(502)
      .json({ error: "Couldn't generate a recommendation right now." });
  }
}
