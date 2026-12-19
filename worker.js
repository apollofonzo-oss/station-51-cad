
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    try {
      if (url.pathname === "/api/test") {
        return json({
          worker: "running",
          database: !!env.DB,
          discordSecret: !!env.DISCORD_WEBHOOK_URL,
          assets: !!env.ASSETS
        });
      }

      if (url.pathname.startsWith("/api/")) {
        if (request.method === "OPTIONS") {
          return new Response(null, { headers: cors() });
        }

        if (request.method !== "POST") {
          return json({ error: "Method not allowed" }, 405);
        }

        const body = await request.json();

        if (url.pathname === "/api/dispatch") {
          const id = String(body.id || "");
          if (!id) return json({ error: "Missing incident id" }, 400);

          const now = new Date();
          const expires = new Date(now.getTime() + 3600000).toISOString();

          await env.DB.prepare(
            `INSERT OR REPLACE INTO incidents
            (id, call_type, location, address, units, priority, caller_info, created_at, expires_at, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`
          ).bind(
            id,
            String(body.type || "Incident"),
            String(body.place || ""),
            String(body.address || ""),
            JSON.stringify(body.units || []),
            String(body.priority || "Normal"),
            String(body.callerInfo || ""),
            now.toISOString(),
            expires
          ).run();

          await discord(env, {
            content: `🚨 STATION 51 DISPATCH: ${id}`
          });

          return json({ ok: true, expiresAt: expires });
        }

        if (url.pathname === "/api/radio") {
          const msg = String(body.text || "");
          if (!msg) return json({ error: "Empty message" }, 400);

          await discord(env, {
            content: `📻 STATION 51 RADIO\n${msg}`
          });

          return json({ ok: true });
        }

        return json({ error: "Unknown API route" }, 404);
      }

      return env.ASSETS.fetch(request);

    } catch (error) {
      return json({
        error: String(error?.message || error),
        stack: String(error?.stack || "")
      }, 500);
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(expireIncidents(env));
  }
};

async function expireIncidents(env) {
  const now = new Date().toISOString();
  const due = await env.DB.prepare(
    "SELECT id FROM incidents WHERE status='ACTIVE' AND expires_at <= ?"
  ).bind(now).all();

  for (const c of due.results || []) {
    await discord(env, {
      content: `⌛ STATION 51: Incident ${c.id} closed. County units have taken care of the incident.`
    });

    await env.DB.prepare(
      "UPDATE incidents SET status='EXPIRED' WHERE id=?"
    ).bind(c.id).run();
  }
}

async function discord(env, payload) {
  if (!env.DISCORD_WEBHOOK_URL) {
    throw new Error("Discord secret is missing");
  }

  const response = await fetch(env.DISCORD_WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error(`Discord returned HTTP ${response.status}: ${await response.text()}`);
  }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...cors()
    }
  });
}

function cors() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS, GET",
    "Access-Control-Allow-Headers": "Content-Type"
  };
}
