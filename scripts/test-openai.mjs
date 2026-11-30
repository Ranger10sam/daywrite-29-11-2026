import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
const env = parseEnv(readFileSync(".env.server", "utf8"));
const key = env.OPENAI_API_KEY || env.AI_API_KEY;
if (!key) {
  console.log("OPENAI_API_KEY is missing in this checkout; no request sent.");
  process.exit(2);
}
const base = new URL(env.AI_API_BASE_URL || "https://api.openai.com/v1");
if (base.origin !== "https://api.openai.com")
  throw new Error("Refusing to transmit the key to a non-OpenAI host.");
const start = Date.now();
try {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: env.AI_MODEL || "gpt-6-luna",
      max_completion_tokens: 256,
      ...(/^gpt-6-luna(?:-|$)/.test(env.AI_MODEL || "gpt-6-luna")
        ? { reasoning_effort: "none" }
        : {}),
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "Return JSON only." },
        { role: "user", content: 'Return {"ok":true}.' },
      ],
    }),
    signal: AbortSignal.timeout(30000),
  });
  const body = await r.json();
  const safe = (x) =>
    typeof x === "string" && /^[a-zA-Z0-9_.-]{1,160}$/.test(x) ? x : undefined;
  console.log(
    JSON.stringify({
      status: r.status,
      model: env.AI_MODEL || "gpt-6-luna",
      elapsedMs: Date.now() - start,
      requestId: safe(r.headers.get("x-request-id")),
      code: safe(body.error?.code),
      param: safe(body.error?.param),
      type: safe(body.error?.type),
      validJson: r.ok
        ? JSON.parse(body.choices[0].message.content).ok === true
        : undefined,
      usage: r.ok ? body.usage : undefined,
    }),
  );
} catch (e) {
  console.log(
    JSON.stringify({
      transportFailure: true,
      type: e.name,
      code: e.cause?.code,
    }),
  );
  process.exitCode = 1;
}
