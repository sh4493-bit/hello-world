"use client";

import { startTransition, useActionState, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { createCaptionAction, type ActionState } from "@/app/actions";
import CopyButton from "@/app/components/copy-button";

const initialState: ActionState = { message: "", success: false };
const MAX_SIDE = 1280;

// Phone photos are several megabytes; shrink them so the upload stays under the server limit.
async function shrinkPhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not read photo."))), "image/jpeg", 0.8);
  });
}

export default function CaptionForm() {
  const [state, formAction, pending] = useActionState(createCaptionAction, initialState);
  const [photo, setPhoto] = useState<{ blob: Blob; preview: string } | null>(null);
  const [photoError, setPhotoError] = useState("");
  // Hides the last caption once a different photo is picked.
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (!photo) return;
    return () => URL.revokeObjectURL(photo.preview);
  }, [photo]);

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setStale(true);
    setPhotoError("");
    setPhoto(null);
    if (!file) return;
    try {
      const blob = await shrinkPhoto(file);
      setPhoto({ blob, preview: URL.createObjectURL(blob) });
    } catch {
      setPhotoError("We couldn't open that file. Try a JPG or PNG photo.");
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!photo) {
      setPhotoError("Choose a photo first.");
      return;
    }
    const data = new FormData(event.currentTarget);
    data.set("photo", photo.blob, "photo.jpg");
    setStale(false);
    startTransition(() => formAction(data));
  }

  return (
    <form className="caption-form" onSubmit={submit}>
      <label htmlFor="caption-photo">1. Choose a photo</label>
      <input id="caption-photo" type="file" accept="image/*" onChange={choosePhoto} disabled={pending} />
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- local preview
        <img className="upload-preview" src={photo.preview} alt="Your chosen photo" />
      ) : null}
      <label htmlFor="caption-tone">2. Pick a tone</label>
      <select id="caption-tone" name="tone" defaultValue="witty" className="tone-select">
        <option value="witty">Witty</option>
        <option value="wholesome">Wholesome</option>
        <option value="deadpan">Deadpan</option>
        <option value="dramatic">Dramatic</option>
      </select>
      <label htmlFor="caption-prompt">3. Add context (optional)</label>
      <textarea
        id="caption-prompt"
        name="prompt"
        maxLength={500}
        placeholder="This was right after our last final..."
      />
      <div className="caption-form-footer">
        <span>Your photo is sent to Google&apos;s Gemini to write the caption. This site doesn&apos;t save it.</span>
        <button className="primary-button" type="submit" disabled={pending || !photo}>
          {pending ? "Finding the line…" : "Generate caption"}
        </button>
      </div>
      <p className={`action-message${state.success ? " action-success" : ""}`} aria-live="polite">
        {photoError || (stale ? "" : state.message)}
      </p>
      {state.caption && !stale ? (
        <div className="caption-result">
          <blockquote>{state.caption}</blockquote>
          <CopyButton key={state.caption} text={state.caption} />
        </div>
      ) : null}
    </form>
  );
}
