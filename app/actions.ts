"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ActionState = {
  message: string;
  success: boolean;
  caption?: string;
};

const TONES = {
  witty: "funny and observant",
  wholesome: "warm, kind, and heartfelt",
  deadpan: "dry, understated, and deadpan",
  dramatic: "over-the-top dramatic, like a movie trailer",
} as const;

const MAX_PHOTO_BYTES = 900_000;
const GEMINI_MODEL = "gemini-3.8-flash";
const GEMINI_RETRY_DELAYS_MS = [1000, 2000, 4000];

export type Tone = keyof typeof TONES;

export async function createCaptionAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError && authError.name !== "AuthSessionMissingError") {
    console.error("Could not verify session before caption generation:", authError.message);
    return { message: "We couldn't verify your sign-in. Please try again.", success: false };
  }
  if (!user) {
    return { message: "Sign in to create a caption.", success: false };
  }

  const photo = formData.get("photo");
  if (!(photo instanceof File) || photo.type !== "image/jpeg" || photo.size === 0) {
    return { message: "Choose a photo first.", success: false };
  }
  if (photo.size > MAX_PHOTO_BYTES) {
    return { message: "That photo is too large. Try a different one.", success: false };
  }

  const promptInput = formData.get("prompt");
  const context = typeof promptInput === "string" ? promptInput.trim() : "";
  if (context.length > 500) {
    return { message: "Keep the context under 500 characters.", success: false };
  }

  const toneInput = formData.get("tone");
  const tone: Tone = typeof toneInput === "string" && toneInput in TONES ? (toneInput as Tone) : "witty";

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { message: "AI captions aren't configured yet. Add GEMINI_API_KEY to the server environment.", success: false };
  }

  const requestBody = JSON.stringify({
    systemInstruction: {
      parts: [{
        text: `Write one ${TONES[tone]} social-media caption for the attached photo. Base it on what is visible and on any context the user gives. Keep it under 180 characters. Do not add hashtags, quotation marks or explanations, and do not name or guess the identity of real people.`,
      }],
    },
    contents: [{
      role: "user",
      parts: [
        { inlineData: { mimeType: "image/jpeg", data: Buffer.from(await photo.arrayBuffer()).toString("base64") } },
        { text: context || "Caption this photo." },
      ],
    }],
    generationConfig: { temperature: 0.9, maxOutputTokens: 2048 },
  });

  // Gemini returns 503/429 during demand spikes, so retry with a growing delay.
  let response: Response | null = null;
  for (let attempt = 0; attempt <= GEMINI_RETRY_DELAYS_MS.length; attempt++) {
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: requestBody,
          cache: "no-store",
        },
      );
    } catch (error) {
      console.error("Gemini request failed:", error);
      return { message: "The caption service couldn't be reached. Please try again.", success: false };
    }
    if (response.ok) break;
    const errorBody = await response.text().catch(() => "");
    console.error("Gemini returned an unsuccessful response:", response.status, errorBody.slice(0, 500));
    if ((response.status !== 503 && response.status !== 429) || attempt === GEMINI_RETRY_DELAYS_MS.length) break;
    await new Promise((resolve) => setTimeout(resolve, GEMINI_RETRY_DELAYS_MS[attempt]));
  }

  if (!response?.ok) {
    const busy = response?.status === 503 || response?.status === 429;
    return {
      message: busy
        ? "Gemini is overloaded right now. Please try again in a minute."
        : "The caption service couldn't make that caption. Please try again.",
      success: false,
    };
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch (error) {
    console.error("Gemini returned invalid JSON:", error);
    return { message: "The caption service returned an unreadable response. Please try again.", success: false };
  }

  const caption = getGeneratedCaption(result);
  if (!caption) {
    console.error("Gemini response did not contain a caption.");
    return { message: "The caption service returned no caption. Please try again.", success: false };
  }

  const { error: insertError } = await supabase.from("caption_generations").insert({
    user_id: user.id,
    // The table requires 8+ characters of description; the photo itself isn't stored.
    prompt: context.length >= 8 ? context : "Uploaded photo",
    caption,
    tone,
  });
  if (insertError) {
    // The visitor still gets their caption even if the history row fails.
    console.error("Could not save generated caption:", insertError.message);
  }

  return { message: "Here's your caption.", success: true, caption };
}

export async function votePhotoAction(
  imageId: string,
  captionId: string | null,
  value: "up" | "down",
): Promise<ActionState> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { message: "Sign in to rate photos.", success: false };
  }
  if (typeof imageId !== "string" || !imageId || (value !== "up" && value !== "down")) {
    return { message: "That vote isn't valid. Please refresh and try again.", success: false };
  }

  const { error } = await supabase.from("photo_votes").insert({
    image_id: imageId,
    caption_id: captionId,
    user_id: user.id,
    value,
  });
  // A repeat vote (23505) still counts as done, so the deck can move on.
  if (error && error.code !== "23505") {
    console.error("Could not save photo vote:", error.message);
    return { message: "Your vote couldn't be saved. Please try again.", success: false };
  }

  return { message: "", success: true };
}

export async function signOutAction() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/");
}

function getGeneratedCaption(result: unknown): string | null {
  if (!result || typeof result !== "object" || !("candidates" in result)) return null;
  const candidates = result.candidates;
  if (!Array.isArray(candidates)) return null;

  const content = candidates[0]?.content;
  if (!content || typeof content !== "object" || !("parts" in content) || !Array.isArray(content.parts)) {
    return null;
  }

  const text = content.parts
    .map((part: unknown) => {
      if (!part || typeof part !== "object" || !("text" in part)) return "";
      return typeof part.text === "string" ? part.text : "";
    })
    .join("")
    .trim();

  return text ? text.slice(0, 280) : null;
}
