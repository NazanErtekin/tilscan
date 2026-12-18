"use client";

import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";

type Props = { onResult: (text: string) => void; disabled?: boolean };

// Reads a QR three ways: live camera, an uploaded picture, or pasted text.
// Desktop Chrome on Linux/Windows has no BarcodeDetector, so jsQR does the decoding.
export default function QrScanner({ onResult, disabled = false }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  // Read inside the camera loop, so a quote already being fetched is not replaced by a new frame.
  const disabledRef = useRef(disabled);
  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!cameraOn) return;
    let stream: MediaStream | null = null;
    let frame = 0;
    let stopped = false;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const tick = () => {
      if (stopped) return;
      const video = videoRef.current;
      if (!disabledRef.current && video && ctx && video.readyState >= video.HAVE_ENOUGH_DATA && video.videoWidth > 0 && video.videoHeight > 0) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
        if (code?.data) {
          stopped = true;
          setCameraOn(false);
          onResult(code.data);
          return;
        }
      }
      frame = requestAnimationFrame(tick);
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();
        if (!stopped) frame = requestAnimationFrame(tick);
      } catch (e) {
        // The user stopped (or restarted) the camera while it was starting: not an error.
        if (stopped) return;
        setCameraError(
          e instanceof DOMException && e.name === "NotAllowedError"
            ? "Camera permission was denied."
            : "No camera available. Upload a picture or paste the QR text instead.",
        );
        setCameraOn(false);
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [cameraOn, onResult]);

  async function decodeFile(file: File) {
    setFileError(null);
    try {
      const bitmap = await createImageBitmap(file);
      // Decoding a large picture takes time; drop the result if another QR got there first.
      if (!mountedRef.current || disabledRef.current) return;
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas");
      ctx.drawImage(bitmap, 0, 0);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(img.data, img.width, img.height);
      if (code?.data) onResult(code.data);
      else setFileError("No QR code found in that picture.");
    } catch {
      if (mountedRef.current) setFileError("That file could not be read as a picture.");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        {cameraOn ? (
          <>
            <video
              ref={videoRef}
              className="aspect-square w-full rounded-2xl bg-black object-cover"
              muted
              playsInline
            />
            <button onClick={() => setCameraOn(false)} className="text-sm underline">
              Stop camera
            </button>
          </>
        ) : (
          <button
            disabled={disabled}
            onClick={() => {
              setCameraError(null);
              setCameraOn(true);
            }}
            className="rounded-full bg-black px-5 py-3 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black"
          >
            Scan with camera
          </button>
        )}
        {cameraError && <p className="text-sm text-red-600">{cameraError}</p>}
      </section>

      <section className="flex flex-col gap-2">
        <label className="text-sm font-medium" htmlFor="qr-file">
          Or upload a picture of the QR
        </label>
        <input
          id="qr-file"
          type="file"
          accept="image/*"
          disabled={disabled}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file && !disabled) decodeFile(file);
            e.target.value = "";
          }}
          className="text-sm"
        />
        {fileError && <p className="text-sm text-red-600">{fileError}</p>}
      </section>

      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (pasted.trim() && !disabled) onResult(pasted.trim());
        }}
      >
        <label className="text-sm font-medium" htmlFor="qr-text">
          Or paste the QR text
        </label>
        <textarea
          id="qr-text"
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          rows={3}
          placeholder="000201010212…"
          className="rounded-xl border border-zinc-300 bg-white p-3 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button
          type="submit"
          disabled={disabled || !pasted.trim()}
          className="self-start rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium disabled:opacity-50 dark:border-zinc-700"
        >
          Use this QR
        </button>
      </form>
    </div>
  );
}
