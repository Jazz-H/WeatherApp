# Clearcast

A weather PWA that turns the forecast for a place into a plain-English plan for the day. Started Dec 6 in the
Standardization Pass from the README and the code; only terms the code already uses.

## Areas

**Forecast**:
The weather for one **Location** in one **Unit system**: current conditions, hourly points and a 7-day outlook, read
from Open-Meteo.
_Avoid_: weather data, weather

**Recommendation**:
The AI-written plan for the day made from a **Forecast**: a **Headline**, a summary, **Activities** with a **Verdict**
each, and a **Best window**.
_Avoid_: summary, AI hero, advice

## Forecast

**Location**:
A named place with coordinates (`GeoLocation`), found by city search or by reverse-geocoding the browser's position.
_Avoid_: city, place

**Local time**:
A time on the **Location**'s own clock, as Open-Meteo gives every forecast time ("2026-06-22T14:00", no offset).
Open-Meteo writes them all with one UTC offset fixed for the response, so after a daylight-saving changeover
`wallTime` re-reads them with the **Location**'s IANA time zone before they are shown or sent to the model. Compared
with now only through `models/localTime.ts`.
_Avoid_: forecast time, timestamp

**Local hour**:
The **Location**'s current hour, named by the instant it began (`localHourKey`). It keys the **Recommendation** cache,
so a new hour there always gets a fresh plan, even where hours start at :30 or :45 past the UTC hour.
_Avoid_: UTC hour, cache hour

**Unit system**:
Imperial (°F, mph, in) or metric (°C, km/h, mm). It follows the **Location**'s country until the user picks one with
the toggle, which is then remembered.
_Avoid_: units setting, locale

**Weather code**:
A WMO weather interpretation code from Open-Meteo, mapped to a label and an icon.
_Avoid_: condition id

## Recommendation

**Activity**:
One thing the user might do today ("Run", "Walk the dog"), with a **Verdict** and a short reason.

**Verdict**:
How good an **Activity** is today: great, ok or skip.
_Avoid_: rating, score

**Best window**:
A short time phrase for the best part of the day ("6-8pm", "after 9pm"), or none.
_Avoid_: time slot

**Headline**:
The **Recommendation**'s one-line verdict on the day, under about ten words.

**Prompt payload**:
The trimmed **Forecast** the model sees: current conditions, the next 12 hours and today's summary. Built on the
server from the coordinates, never taken from the request.
_Avoid_: trimmed forecast, prompt

**Daily cap**:
The most model calls a warm server instance makes in a day (`MAX_AI_CALLS_PER_DAY`, 500 by default).
_Avoid_: rate limit, quota

## Look

**Adaptive Sky**:
The page background, a gradient chosen by the **Sky category** of the current conditions.
_Avoid_: theme, background

**Sky category**:
One of clear, cloud (each by day or night), fog, rain, snow or storm, worked out from the **Weather code** and day or
night.
