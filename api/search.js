import { searchSongs } from "../lib/musicApi.mjs";

export default async function handler(req, res) {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const data = await searchSongs(url.searchParams.get("q") || "");
  res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=86400");
  res.status(200).json(data);
}
