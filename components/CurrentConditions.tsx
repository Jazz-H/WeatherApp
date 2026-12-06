import type { Forecast } from "../models/weather";
import { unitLabels } from "../models/weather";
import { getWeatherInfo } from "../models/weatherCodes";
import { round } from "../utils/format";

interface CurrentConditionsProps {
  forecast: Forecast;
}

const CurrentConditions = ({ forecast }: CurrentConditionsProps) => {
  const { current, location, units } = forecast;
  const today = forecast.daily[0];
  const labels = unitLabels(units);
  const { label, icon: Icon } = getWeatherInfo(
    current.weatherCode,
    current.isDay,
  );

  const place = [location.name, location.admin1, location.country]
    .filter(Boolean)
    .join(", ");

  const stats = [
    {
      label: "Feels like",
      value: `${round(current.apparentTemperature)}${labels.temperature}`,
    },
    { label: "Humidity", value: `${round(current.humidity)}%` },
    { label: "Wind", value: `${round(current.windSpeed)} ${labels.windSpeed}` },
    {
      label: "Precip",
      value: `${current.precipitation} ${labels.precipitation}`,
    },
  ];

  return (
    <section className="text-white" aria-label="Current conditions">
      <h2 className="text-2xl font-semibold break-words">{place}</h2>
      <div className="flex items-center justify-between mt-2">
        <div className="flex items-center gap-3">
          <Icon size={88} aria-hidden className="text-white" />
          <div>
            <p className="text-7xl font-bold leading-none">
              {round(current.temperature)}
              {labels.temperature}
            </p>
            <p className="text-white/80 mt-1">{label}</p>
          </div>
        </div>
        {today && (
          <div className="text-right">
            <p className="text-xs uppercase tracking-wide text-white/50">
              Today
            </p>
            <p className="text-lg font-semibold">
              <span aria-label="High">↑ {round(today.tempMax)}°</span>
              <span className="text-white/50">
                {" "}
                · ↓ {round(today.tempMin)}°
              </span>
            </p>
          </div>
        )}
      </div>

      <dl className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2 mt-5">
        {stats.map((s) => (
          <div
            key={s.label}
            className="rounded-xl bg-white/10 border border-white/10 backdrop-blur-sm px-3 py-2"
          >
            <dt className="text-xs uppercase tracking-wide text-white/60">
              {s.label}
            </dt>
            <dd className="text-lg font-semibold">{s.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
};

export default CurrentConditions;
