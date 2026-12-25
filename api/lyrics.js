import { getLyrics } from "../lib/musicApi.mjs";

export default async function handler(req, res) {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const data = await getLyrics(
    url.searchParams.get("title") || "",
    url.searchParams.get("artist") || "",
    url.searchParams.get("album") || "",
    Number(url.searchParams.get("duration") || 0)
  );
  res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
  res.status(200).json(data);
}
