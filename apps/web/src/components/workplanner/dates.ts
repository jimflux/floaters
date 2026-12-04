export const today = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/London",
}).format(new Date());
export const defaultHorizon = Number(today.slice(0, 4)) + 1 + "-12-31";
