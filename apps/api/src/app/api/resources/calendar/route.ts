import { createSign } from "node:crypto";
import { authenticate } from "@/lib/auth";
import { json, error } from "@/lib/api-helpers";

const tokenEndpoint = "https://oauth2.googleapis.com/token";

async function accessToken(credentials: string) {
  const account = JSON.parse(
    Buffer.from(credentials, "base64").toString("utf8"),
  );
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const claims = encode({
    iss: account.client_email,
    aud: tokenEndpoint,
    scope: "https://www.googleapis.com/auth/calendar.events.readonly",
    iat: now,
    exp: now + 3600,
  });
  const unsigned = encode({ alg: "RS256", typ: "JWT" }) + "." + claims;
  const signature = createSign("RSA-SHA256")
    .update(unsigned)
    .sign(account.private_key, "base64url");
  const result = await fetch(tokenEndpoint, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: unsigned + "." + signature,
    }),
  });
  if (!result.ok) throw new Error("Calendar authentication failed");
  const { access_token } = await result.json();
  if (typeof access_token !== "string" || !access_token)
    throw new Error("Calendar authentication failed");
  return access_token;
}

export async function GET(request: Request) {
  const auth = authenticate(request.headers);
  if (!auth.ok)
    return error("Sign in to Floaters to read the calendar.", auth.status);
  const calendar = process.env.FLUX_GOOGLE_CALENDAR_ID;
  const credentials = process.env.FLUX_GOOGLE_CALENDAR_SERVICE_ACCOUNT;
  if (!calendar || !credentials)
    return error(
      "The Flux Google Calendar reader has not been configured.",
      503,
    );
  const currentYear = new Date().getUTCFullYear();
  const year = Number(new URL(request.url).searchParams.get("year"));
  if (
    !Number.isInteger(year) ||
    year < currentYear - 1 ||
    year > currentYear + 2
  )
    return error("Choose a planning year.");
  try {
    const token = await accessToken(credentials);
    const url = new URL(
      "https://www.googleapis.com/calendar/v3/calendars/" +
        encodeURIComponent(calendar) +
        "/events",
    );
    url.search = new URLSearchParams({
      q: "IKEA",
      singleEvents: "true",
      timeZone: "Europe/London",
      maxResults: "2500",
      timeMin: year + "-01-01T00:00:00Z",
      timeMax: year + 1 + "-01-01T00:00:00Z",
      fields:
        "nextPageToken,items(id,summary,status,start,end,attendees(self,responseStatus))",
    }).toString();
    const events = [];
    do {
      const page = await fetch(url, {
        headers: { Authorization: "Bearer " + token },
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (!page.ok) throw new Error("Calendar read failed");
      const body = await page.json();
      for (const event of body.items || []) {
        if (
          !event.id ||
          !/\bIKEA\b/i.test(event.summary) ||
          event.status === "cancelled" ||
          event.attendees?.some(
            (a: { self?: boolean; responseStatus?: string }) =>
              a.self && a.responseStatus === "declined",
          )
        )
          continue;
        events.push({
          id: event.id,
          title: event.summary,
          start: event.start,
          end: event.end,
        });
      }
      if (!body.nextPageToken) break;
      url.searchParams.set("pageToken", body.nextPageToken);
    } while (true);
    return json({ events, year });
  } catch {
    return error(
      "Could not read the Flux Google Calendar. Check its reader access and try again.",
      502,
    );
  }
}
