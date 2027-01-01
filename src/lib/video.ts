// A lesson link → how to play it on our page: YouTube, Vimeo, Google Drive and Loom as embeds, video files in <video>,
// anything else opens in a new tab. Embeds must also be allowed in frame-src (next.config.ts).
export type Player = { kind: "iframe" | "video" | "link"; src: string };

export function playerFor(url: string): Player {
  try {
    const u = new URL(url), host = u.hostname.replace(/^(www|m)\./, "");
    const id = (re: RegExp, s: string) => s.match(re)?.[1];
    const yt = host === "youtu.be" ? id(/^\/([\w-]{6,20})/, u.pathname)
      : host === "youtube.com" || host === "youtube-nocookie.com" ? (u.searchParams.get("v")?.match(/^[\w-]{6,20}$/)?.[0] ?? id(/^\/(?:embed|shorts|live)\/([\w-]{6,20})/, u.pathname)) : undefined;
    if (yt) return { kind: "iframe", src: `https://www.youtube-nocookie.com/embed/${yt}?rel=0` };
    const vimeo = host === "vimeo.com" ? id(/^\/(\d+)/, u.pathname) : host === "player.vimeo.com" ? id(/^\/video\/(\d+)/, u.pathname) : undefined;
    if (vimeo) return { kind: "iframe", src: `https://player.vimeo.com/video/${vimeo}` };
    const drive = host === "drive.google.com" ? (id(/\/file\/d\/([\w-]+)/, u.pathname) ?? u.searchParams.get("id")?.match(/^[\w-]+$/)?.[0]) : undefined;
    if (drive) return { kind: "iframe", src: `https://drive.google.com/file/d/${drive}/preview` };
    const loom = host === "loom.com" ? id(/^\/(?:share|embed)\/(\w+)/, u.pathname) : undefined;
    if (loom) return { kind: "iframe", src: `https://www.loom.com/embed/${loom}` };
    if (u.protocol === "https:" && /\.(mp4|webm|ogv|m4v|mov)$/i.test(u.pathname)) return { kind: "video", src: url };
  } catch { /* not a URL: fall through */ }
  return { kind: "link", src: url };
}

// Plays in our own <video> (an uploaded file or a link to a video file): the only lessons that can carry our subtitles.
export const ownPlayer = (r: { url: string | null; file_path: string | null }) => !!r.file_path || (!!r.url && playerFor(r.url).kind === "video");

// Players that tell our page where the video is, so skipping ahead can be stopped: our own <video>, YouTube, Vimeo and Bunny.
export const tracksTime = (p: Player) => p.kind === "video" || /^https:\/\/(www\.youtube(-nocookie)?\.com|player\.vimeo\.com|(player|iframe)\.mediadelivery\.net)\//.test(p.src);
