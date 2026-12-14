/** Never use the seed template as an API key. Accept a pasted header or a bare key. */
export function rapidKey(value: unknown): string {
  if (typeof value !== "string" || value.length > 600) return "";
  const trimmed = value.trim().replace(/^x-rapidapi-key\s*:\s*/i,"").replace(/^(["'])(.+)\1$/, "$2").trim();
  return /^[a-zA-Z0-9._~-]{16,512}$/.test(trimmed) && !/^(?:your[-_]|example[-_]|replace[-_]|undefined$)/i.test(trimmed) ? trimmed : "";
}

export interface ConnectionResult { ok: boolean; error?: string; status?: number; ownerId?: string; }
export function connectionMessage(result?: ConnectionResult): string {
  if (result?.ok) return "Connected to Twttr.";
  const code = result?.status;
  if (result?.error === "no-twttr-config") return "No RapidAPI key saved.";
  if (result?.error === "invalid-twttr-key") return "The RapidAPI setting contains a placeholder or malformed key.";
  if (result?.error === "empty-profile") return "Twttr returned no readable profile or matching posts. Verify your handle and provider access.";
  if (result?.error === "provider-data") return "Twttr returned an error inside its response. No credential was changed.";
  if (result?.error === "thin-voice") return "Fewer than eight recent authored replies qualified. Your saved style is unchanged.";
  if (result?.error === "voice-settings") return "Save your handle, resume the X copilot and enable learning in Best bets first.";
  if (result?.error === "invalid-handle") return "Save a valid X handle in Goobi first.";
  if (result?.error === "bad-profile") return "Neither the Twttr profile nor recent posts verified this account. History unchanged.";
  if (result?.error === "changed") return "Settings changed during verification. Try again.";
  if (result?.error?.startsWith("budget-")) return "The X data budget has paused searches.";
  if (result?.error === "endpoint-disabled") return "This endpoint is disabled on the current Twttr plan.";
  if (code === 401) return "RapidAPI rejected this credential (HTTP 401). Use the application key for the account subscribed to Twttr.";
  if (code === 403) return "RapidAPI denied Twttr access (HTTP 403). Check the application and subscription.";
  if (code === 429) return "The provider rate or quota limit was reached (HTTP 429).";
  return code ? `Twttr request failed (HTTP ${code}).` : "Could not reach the X data provider.";
}
