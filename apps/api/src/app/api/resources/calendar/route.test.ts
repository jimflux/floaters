import { generateKeyPairSync } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("@/lib/auth", () => ({
  authenticate: (headers: Headers) =>
    headers.get("authorization") ? { ok: true } : { ok: false, status: 401 },
}));
import { GET } from "./route";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("requires an authenticated request before contacting Google", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  expect(
    (await GET(new Request("https://example.org/api/resources/calendar")))
      .status,
  ).toBe(401);
  expect(fetcher).not.toHaveBeenCalled();
});

it("reads recurring instances and returns only active IKEA events across all pages", async () => {
  const year = new Date().getUTCFullYear();
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  vi.stubEnv("FLUX_GOOGLE_CALENDAR_ID", "test-calendar");
  vi.stubEnv(
    "FLUX_GOOGLE_CALENDAR_SERVICE_ACCOUNT",
    Buffer.from(
      JSON.stringify({
        client_email: "test@example.org",
        private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
      }),
    ).toString("base64"),
  );
  const start = { date: year + "-04-12" },
    end = { date: year + "-04-13" };
  const event = { id: "event", summary: "Workshop · IKEA", start, end };
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ access_token: "test-token" }))
    .mockResolvedValueOnce(
      Response.json({
        nextPageToken: "p2",
        items: [
          { ...event, status: "cancelled" },
          { ...event, summary: "Private meeting" },
        ],
      }),
    )
    .mockResolvedValueOnce(Response.json({ items: [event] }));
  vi.stubGlobal("fetch", fetcher);
  const response = await GET(
    new Request("https://example.org/api/resources/calendar?year=" + year, {
      headers: { authorization: "test" },
    }),
  );
  expect(await response.json()).toEqual({
    year,
    events: [{ id: "event", title: event.summary, start, end }],
  });
  expect(fetcher).toHaveBeenCalledTimes(3);
  const url = new URL(fetcher.mock.calls[2][0]);
  expect(url.searchParams.get("singleEvents")).toBe("true");
  expect(url.searchParams.get("pageToken")).toBe("p2");
});
