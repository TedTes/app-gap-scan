"use client";
// "/" opens Discover. Links from the original page (/#niche/…, /#apps, …) still land in the right place.
import { useEffect } from "react";
import { useRouter } from "next/navigation";

const OLD: Record<string, string> = { discover: "/discover", new: "/new", neglected: "/neglected", abandoned: "/neglected", apps: "/apps", filter: "/apps", jobs: "/discover", reviews: "/discover", results: "/discover", watch: "/watch", settings: "/settings" };
export default function Home() {
  const router = useRouter();
  useEffect(() => {
    const h = location.hash.slice(1);
    if (h.startsWith("niche/")) { const [, job, sec, run] = h.split("/"); router.replace(`/niche/${job}/${sec || "overview"}${run ? "/" + run : ""}`); return; }
    router.replace(OLD[h] || "/discover");
  }, [router]);
  return null;
}
