import type { MetadataRoute } from "next";

// "Install as an app" (Add to Home screen): opens the student portal in its own window.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Arka Infotech", short_name: "Arka", description: "Your courses, classes and progress at Arka Infotech.",
    start_url: "/portal", scope: "/", display: "standalone", background_color: "#f4f7fc", theme_color: "#0b1f73",
    icons: [{ src: "/icon.png", sizes: "512x512", type: "image/png", purpose: "any" }, { src: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  };
}
