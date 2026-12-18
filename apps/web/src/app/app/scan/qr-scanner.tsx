"use client";

import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";

type Props = { onResult: (text: string) => void; disabled?: boolean };

// Reads a QR three ways: live camera, an uploaded picture, or pasted text.
// Desktop Chrome on Linux/Windows has no BarcodeDetector, so jsQR does the decoding.
export default function QrScanner({ onResult, disabled = false }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  // The scan screen opens straight onto the camera (design: "Kamera görüntüsü ve sarı köşeler").
  const [cameraOn, setCameraOn] = useState(true);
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
    <div className="flex flex-col gap-5">
      {/* Viewfinder with the yellow corners from the design. */}
      <div className="relative aspect-[4/5] w-full overflow-hidden rounded-3xl bg-pine-3">
        {cameraOn ? (
          <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
            <p className="text-[18px]">{cameraError ?? "The camera is off."}</p>
            <button
              disabled={disabled}
              onClick={() => {
                setCameraError(null);
                setCameraOn(true);
              }}
              className="rounded-[14px] bg-gold px-5 py-3 text-[18px] font-medium text-pine disabled:opacity-50"
            >
              Turn on camera
            </button>
          </div>
        )}
        <Corners />
      </div>
      <p className="text-center text-[18px]">Point your camera at the code on the counter.</p>

      <details className="rounded-[14px] border-2 border-line px-4 py-3 text-[17px]">
        <summary className="cursor-pointer font-medium">Other ways to add a code</summary>
        <div className="mt-4 flex flex-col gap-5">
          <label className="flex flex-col gap-2">
            Upload a picture of the code
            <input
              type="file"
              accept="image/*"
              disabled={disabled}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file && !disabled) decodeFile(file);
                e.target.value = "";
              }}
              className="text-[16px]"
            />
          </label>
          {fileError && <p className="text-[16px] text-gold">{fileError}</p>}
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (pasted.trim() && !disabled) onResult(pasted.trim());
            }}
          >
            <label htmlFor="qr-text">Paste the code text</label>
            <textarea
              id="qr-text"
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              rows={3}
              placeholder="000201010212…"
              className="rounded-[14px] border-2 border-line bg-deep p-3 font-mono text-[16px] text-white placeholder:text-white/40"
            />
            <button
              type="submit"
              disabled={disabled || !pasted.trim()}
              className="self-start rounded-[14px] border-2 border-line px-4 py-2 font-medium disabled:opacity-50"
            >
              Use this code
            </button>
          </form>
        </div>
      </details>
    </div>
  );
}

function Corners() {
  const c = "absolute h-9 w-9 border-gold";
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-[18%]">
      <span className={`${c} top-0 left-0 rounded-tl-lg border-t-[6px] border-l-[6px]`} />
      <span className={`${c} top-0 right-0 rounded-tr-lg border-t-[6px] border-r-[6px]`} />
      <span className={`${c} bottom-0 left-0 rounded-bl-lg border-b-[6px] border-l-[6px]`} />
      <span className={`${c} right-0 bottom-0 rounded-br-lg border-r-[6px] border-b-[6px]`} />
    </div>
  );
}
