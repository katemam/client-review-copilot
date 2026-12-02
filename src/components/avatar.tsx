"use client";

import { useEffect, useRef, useState } from "react";
import { Building2 } from "lucide-react";
import { AVATAR_PHOTOS } from "@/data/avatars";
import type { Client } from "@/domain/types";

/**
 * Client portraits. If public/avatars/<client id>.jpg exists, it is shown; it must be an
 * AI-generated face of a person who does not exist, never a photo of a real person, because some
 * fictional clients are linked to investigations. Otherwise an illustrated portrait is drawn in
 * code. Legal entities get a building instead of a face.
 */
type Hair = "short" | "side" | "long" | "bob" | "bun" | "bald";
interface Look { hair: Hair; glasses?: boolean; beard?: boolean; bg: string; skin: string }

const INK = "#16201b";
const LOOKS: Record<string, Look | [Look, Look]> = {
  "CL-1041": { hair: "long", bg: "#e6ede8", skin: "#f6efe8" },
  "CL-1203": { hair: "short", beard: true, bg: "#e7e2d8", skin: "#e8cfb6" },
  "CL-1219": { hair: "bun", glasses: true, bg: "#dfe6ee", skin: "#f8f1ea" },
  "CL-1276": [{ hair: "side", glasses: true, bg: "#e4e8df", skin: "#f5ece4" }, { hair: "bob", bg: "#e9e3ea", skin: "#f7eee7" }],
  "CL-1302": { hair: "side", bg: "#e3e9e4", skin: "#efdcc6" },
  "CL-1318": { hair: "long", glasses: true, bg: "#ece5dc", skin: "#f3e3d4" },
  "CL-1361": { hair: "bob", bg: "#e2e7ef", skin: "#f6ece3" },
};

function hairPath(hair: Hair) {
  switch (hair) {
    case "short": return <path d="M11 19.5c0-6 4-9.5 9-9.5s9 3.5 9 9.5c-1.6-2.8-4.6-4.6-9-4.6s-7.4 1.8-9 4.6Z" fill={INK} />;
    case "side": return <path d="M10.8 20c-.4-6.4 3.8-10.2 9.4-10.2 5.2 0 9 3.4 9 9.4-3.2-.2-7.6-1.6-10.4-4.6-1.6 2.6-4.4 4.6-8 5.4Z" fill={INK} />;
    case "long": return <path d="M9.6 31c-.8-3.4-.6-8 .2-11.4C11 13.4 15 9.8 20.2 9.8c5.4 0 9.4 3.8 10.2 10 .4 3.4.4 8-.4 11.2-1.4-.6-2.4-1.6-2.8-3V19.6c-2.6-1-5.6-3-7.4-5.4-1.4 2.6-4 4.6-7.4 5.6V28c-.4 1.4-1.4 2.4-2.8 3Z" fill={INK} />;
    case "bob": return <path d="M10.2 26.4c-1-3-1-6.4 0-9 1.6-4.6 5.4-7.4 10-7.4s8.4 2.8 10 7.4c1 2.6 1 6 0 9-1-.4-1.8-1.2-2-2.4v-5.4c-3.2-.4-6.6-2.2-8.4-4.6-1.6 2.4-4.6 4.2-7.6 4.6V24c-.2 1.2-1 2-2 2.4Z" fill={INK} />;
    case "bun": return <g fill={INK}><circle cx="20" cy="7.6" r="3.6" /><path d="M11 20c0-6 4-9.6 9-9.6s9 3.6 9 9.6c-2.6-1.4-5.6-3.6-7.2-6-1.8 2.8-6 5.2-10.8 6Z" /></g>;
    case "bald": return null;
  }
}

function Face({ look, size, offset = 0 }: { look: Look; size: number; offset?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" style={{ marginLeft: offset }} aria-hidden>
      <circle cx="20" cy="20" r="20" fill={look.bg} />
      <path d="M7.5 40c1.4-6.4 6.4-9.6 12.5-9.6S31.1 33.6 32.5 40Z" fill="#ffffff" stroke={INK} strokeWidth="1.3" />
      <ellipse cx="20" cy="20.5" rx="8.6" ry="10" fill={look.skin} stroke={INK} strokeWidth="1.3" />
      {hairPath(look.hair)}
      <circle cx="16.8" cy="21.2" r="0.95" fill={INK} />
      <circle cx="23.2" cy="21.2" r="0.95" fill={INK} />
      <path d="M17.6 25.6c1.4 1.2 3.4 1.2 4.8 0" fill="none" stroke={INK} strokeWidth="1.2" strokeLinecap="round" />
      {look.glasses && (
        <g fill="none" stroke={INK} strokeWidth="1.1">
          <circle cx="16.8" cy="21.2" r="2.5" /><circle cx="23.2" cy="21.2" r="2.5" /><path d="M19.3 21.2h1.4" />
        </g>
      )}
      {look.beard && <path d="M12.4 24.2c.8 4.6 3.8 6.6 7.6 6.6s6.8-2 7.6-6.6c-1.8 1.6-4.4 2.4-7.6 2.4s-5.8-.8-7.6-2.4Z" fill={INK} />}
    </svg>
  );
}

export function ClientAvatar({ client, size = 36 }: { client: Pick<Client, "id" | "kind">; size?: number }) {
  const look = LOOKS[client.id];
  if (client.kind === "entity" || !look) {
    return (
      <span aria-hidden className="grid shrink-0 place-items-center rounded-[12px] border border-line bg-[#eef3ef] text-brand-ink" style={{ width: size, height: size }}>
        <Building2 style={{ width: size * 0.46, height: size * 0.46 }} strokeWidth={1.6} />
      </span>
    );
  }
  const drawing = Array.isArray(look) ? <Couple looks={look} size={size} /> : <span className="block overflow-hidden rounded-full"><Face look={look} size={size} /></span>;
  return AVATAR_PHOTOS.has(client.id) ? <Photo id={client.id} size={size} fallback={drawing} /> : drawing;
}

function Couple({ looks, size }: { looks: [Look, Look]; size: number }) {
  const small = Math.round(size * 0.7);
  return (
    <span aria-hidden className="relative block" style={{ width: size, height: size }}>
      <span className="absolute left-0 top-0 overflow-hidden rounded-full"><Face look={looks[0]} size={small} /></span>
      <span className="absolute bottom-0 right-0 overflow-hidden rounded-full" style={{ boxShadow: "0 0 0 2px #fff" }}><Face look={looks[1]} size={small} /></span>
    </span>
  );
}

/** Shows the drawing until the photo has loaded; keeps the drawing if there is no photo. */
function Photo({ id, size, fallback }: { id: string; size: number; fallback: React.ReactNode }) {
  const [state, setState] = useState<"loading" | "loaded" | "missing">("loading");
  const img = useRef<HTMLImageElement | null>(null);
  // A cached image can finish loading before React attaches onLoad; check once after mounting.
  useEffect(() => {
    const el = img.current;
    if (el?.complete) setState(el.naturalWidth > 0 ? "loaded" : "missing");
  }, []);
  return (
    <span aria-hidden className="relative block shrink-0" style={{ width: size, height: size }}>
      {state !== "loaded" && fallback}
      {state !== "missing" && (
        // eslint-disable-next-line @next/next/no-img-element -- tiny local portraits; no optimisation needed
        <img
          ref={img}
          src={`/avatars/${id}.jpg`}
          alt=""
          width={size}
          height={size}
          onLoad={() => setState("loaded")}
          onError={() => setState("missing")}
          className="absolute inset-0 rounded-full object-cover transition-opacity duration-300"
          style={{ width: size, height: size, opacity: state === "loaded" ? 1 : 0, boxShadow: "0 0 0 1px rgba(14,42,30,0.08)" }}
        />
      )}
    </span>
  );
}
