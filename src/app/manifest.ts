import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "OZ Kälte CRM",
    short_name: "OZ CRM",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#136fa6",
    lang: "de",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
