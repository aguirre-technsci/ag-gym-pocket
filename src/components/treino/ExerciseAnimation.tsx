import { useEffect, useRef, useState } from "react";
import { Dumbbell } from "lucide-react";
import { parseGIF, decompressFrames, type ParsedFrame } from "gifuct-js";
import { findExercise } from "@/lib/today-store";

/**
 * Reproduz o GIF do exercício em "ping-pong" (0→N→0→N) usando um canvas
 * com frames decodificados via gifuct-js. Loop perfeito sem salto.
 *
 * Procura `/exercises/{exerciseId}.gif`. Quando o asset ainda não existe,
 * mostra placeholder neutro (ícone + label) sem layout-shift.
 *
 * Cacheia frames decodificados em memória por exerciseId.
 */

interface DecodedGif {
  width: number;
  height: number;
  frames: ParsedFrame[];
  // canvas buffers já compostos por frame (acumulando disposals)
  framesBitmap: ImageData[];
}

const cache = new Map<string, Promise<DecodedGif | null>>();

async function loadGif(url: string): Promise<DecodedGif | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    const gif = parseGIF(buf);
    const frames = decompressFrames(gif, true);
    if (!frames.length) return null;

    const w = gif.lsd.width;
    const h = gif.lsd.height;
    const offscreen = document.createElement("canvas");
    offscreen.width = w;
    offscreen.height = h;
    const ctx = offscreen.getContext("2d");
    if (!ctx) return null;

    const framesBitmap: ImageData[] = [];
    const tmp = document.createElement("canvas");
    const tmpCtx = tmp.getContext("2d");
    if (!tmpCtx) return null;

    for (const frame of frames) {
      const { dims, patch, disposalType } = frame;
      tmp.width = dims.width;
      tmp.height = dims.height;
      const patchImage = new ImageData(new Uint8ClampedArray(patch), dims.width, dims.height);
      tmpCtx.putImageData(patchImage, 0, 0);
      ctx.drawImage(tmp, dims.left, dims.top);
      framesBitmap.push(ctx.getImageData(0, 0, w, h));
      if (disposalType === 2) {
        ctx.clearRect(dims.left, dims.top, dims.width, dims.height);
      }
    }
    return { width: w, height: h, frames, framesBitmap };
  } catch {
    return null;
  }
}

export function ExerciseAnimation({
  exerciseId,
  className = "",
  alt,
  fallbackLabel,
  paused = false,
}: {
  exerciseId: string;
  className?: string;
  alt?: string;
  fallbackLabel?: string;
  paused?: boolean;
}) {
  const [status, setStatus] = useState<"loading" | "ok" | "missing">("loading");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const url = `/exercises/${exerciseId}.gif`;

  useEffect(() => {
    let cancelled = false;
    if (!cache.has(url)) cache.set(url, loadGif(url));
    cache.get(url)!.then((gif) => {
      if (cancelled) return;
      if (!gif) {
        setStatus("missing");
        return;
      }
      setStatus("ok");

      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = gif.width;
      canvas.height = gif.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      let last = performance.now();
      let idx = 0;
      let dir: 1 | -1 = 1;
      let acc = 0;

      // Sempre desenha o primeiro frame, mesmo pausado — antes este bloco só
      // rodava dentro do tick(), e o tick() só pintava quando !paused, então
      // exercícios pausados (cards/listas) nunca chegavam a desenhar nada.
      const firstFrame = gif.framesBitmap[0];
      if (firstFrame) ctx.putImageData(firstFrame, 0, 0);

      if (paused) return;

      const tick = (now: number) => {
        const dt = now - last;
        last = now;
        acc += dt;
        const delay = Math.max(20, gif.frames[idx]?.delay ?? 80);
        while (acc >= delay) {
          acc -= delay;
          idx += dir;
          if (idx >= gif.frames.length) {
            idx = gif.frames.length - 1;
            dir = -1;
          } else if (idx < 0) {
            idx = 0;
            dir = 1;
          }
        }
        const bitmap = gif.framesBitmap[idx];
        if (bitmap) ctx.putImageData(bitmap, 0, 0);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    });

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [url, paused]);

  if (status === "missing") {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-secondary/40 text-muted-foreground ${className}`}
        aria-label={alt ?? "Sem animação disponível"}
      >
        <Dumbbell className="h-1/3 w-1/3 opacity-40" />
        {fallbackLabel && (
          <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-widest opacity-60">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden ${className}`}>
      {status === "loading" && <div className="absolute inset-0 bg-secondary/40 animate-pulse" />}
      <canvas
        ref={canvasRef}
        aria-label={alt ?? `Animação de ${exerciseId}`}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          display: status === "loading" ? "none" : "block",
        }}
      />
    </div>
  );
}
