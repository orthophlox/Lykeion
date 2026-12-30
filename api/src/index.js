const VERSION = "0.1.0";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      if (request.method !== "GET") {
        return json({ error: "method_not_allowed" }, 405);
      }
      return json({ status: "ok", service: "exarchivo-api", version: VERSION });
    }

    return json({ error: "not_found" }, 404);
  },
};
