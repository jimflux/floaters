import {
  error,
  json,
  requireConnection,
  handleError,
  AuthError,
} from "@/lib/api-helpers";
import { burnbarConfig } from "@/lib/hours/burnbar";

export async function GET() {
  try {
    await requireConnection();
    const config = burnbarConfig();
    if (!config) return error("BurnBar reader is not configured", 503);
    const response = await fetch(config.url + "/api/resources", {
      headers: { Authorization: "Bearer " + config.token },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return error("BurnBar capacity is unavailable", 502);
    return json(await response.json());
  } catch (e) {
    return e instanceof AuthError
      ? handleError(e)
      : error("Could not read BurnBar capacity", 502);
  }
}
