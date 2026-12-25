import { createAPIFileRoute } from "@tanstack/react-start/api";

export const APIRoute = createAPIFileRoute("/api/items/$id")({
  GET: async () => new Response("ok"),
  POST: async () => new Response("created"),
});
