import { NextRequest, NextResponse } from "next/server";
import { loginSecret, SESSION_COOKIE } from "@/lib/auth";
import { cookieClaims, nowSeconds, sign } from "@/lib/flux-session.js";

// A signed-in Floaters owner can delegate MCP access without sharing CONNECT_SECRET.
export async function GET(request:NextRequest) {
  const secret=loginSecret();
  if(!secret)return new Response("Floaters sign-in is not configured.",{status:503});
  const claims=cookieClaims({headers:{cookie:request.headers.get("cookie")||""}},SESSION_COOKIE,secret,"session");
  if(!claims||typeof claims.u!=="string")return NextResponse.redirect(new URL("https://login.flux.am/?next=https%3A%2F%2Ffloaters.flux.am%2Fconnect-flux-apps"));
  const token=sign(secret,{typ:"floaters-flux-apps",u:claims.u,exp:nowSeconds()+90*86400});
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Floaters MCP access</title><main><h1>Connect Floaters to Flux Apps</h1><p>This private key grants access to your Floaters MCP tools, including saved forecasts and resource bookings, for 90 days.</p><label>Floaters access key<br><textarea readonly rows="6">${token}</textarea></label><p><a href="https://cutter.flux.am/connect-flux-apps">Open Flux Apps setup</a></p></main></html>`,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"}});
}
