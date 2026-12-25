import { getArtwork } from "../lib/musicApi.mjs";

export default async function handler(req, res) {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const data = await getArtwork(
    url.searchParams.get("title") || "",
    url.searchParams.get("artist") || ""
  );
  res.setHeader("Cache-Control", "s-maxage=86400, stale-while-revalidate=604800");
  res.status(200).json(data);
}
