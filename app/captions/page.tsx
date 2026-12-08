import { redirect } from "next/navigation";
import PhotoDeck, { type PhotoCard } from "@/app/captions/photo-deck";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const DECK_SIZE = 20;
const BATCH_SIZE = 100;

type ImageRow = {
  id: string | number;
  url?: string | null;
  cdn_url?: string | null;
  image_url?: string | null;
};

export default async function CaptionsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const photos: { imageId: string; url: string }[] = [];
  let loadError: string | null = null;

  // Walk the images table in batches until there are enough unvoted photos.
  for (let from = 0; photos.length < DECK_SIZE; from += BATCH_SIZE) {
    const { data: images, error } = await supabase
      .from("images")
      .select("*")
      .order("id")
      .range(from, from + BATCH_SIZE - 1);
    if (error) {
      loadError = error.message;
      break;
    }

    const rows = (images ?? []) as ImageRow[];
    if (rows.length === 0) break;

    const { data: votes, error: votesError } = await supabase
      .from("photo_votes")
      .select("image_id")
      .eq("user_id", user.id)
      .in("image_id", rows.map((row) => String(row.id)));
    if (votesError) {
      loadError = votesError.message;
      break;
    }

    const voted = new Set((votes ?? []).map((vote) => vote.image_id));
    for (const row of rows) {
      const url = row.url ?? row.cdn_url ?? row.image_url;
      if (url && !voted.has(String(row.id))) photos.push({ imageId: String(row.id), url });
    }
    if (rows.length < BATCH_SIZE) break;
  }

  const deck = photos.slice(0, DECK_SIZE);
  const captionByImage = new Map<string, { id: string; content: string }>();
  if (deck.length > 0) {
    const { data: captions, error } = await supabase
      .from("captions")
      .select("id, content, image_id")
      .in("image_id", deck.map((photo) => photo.imageId));
    if (error) console.error("Could not load photo captions:", error.message);
    for (const caption of captions ?? []) {
      const imageId = String(caption.image_id);
      if (caption.content && !captionByImage.has(imageId)) {
        captionByImage.set(imageId, { id: String(caption.id), content: caption.content });
      }
    }
  }

  const cards: PhotoCard[] = deck.map((photo) => ({
    ...photo,
    captionId: captionByImage.get(photo.imageId)?.id ?? null,
    caption: captionByImage.get(photo.imageId)?.content ?? null,
  }));

  if (loadError) console.error("Could not load photos:", loadError);

  return (
    <main className="deck-page">
      <p className="eyebrow">Photo captions</p>
      <h1>Keep it or skip it?</h1>
      {loadError ? (
        <div className="data-notice" role="alert">
          Photos are unavailable right now. Run supabase/setup.sql in the Supabase SQL editor, then refresh.
        </div>
      ) : (
        <PhotoDeck cards={cards} />
      )}
    </main>
  );
}
