import { redirect } from "next/navigation";
import PhotoDeck, { type PhotoCard } from "@/app/captions/photo-deck";
import photos from "@/app/captions/photos.json";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// photos.json holds public photos, each with its most-liked public caption,
// taken from the Supabase teaching data snapshot (2026-10-19).
const PHOTOS: PhotoCard[] = photos;
const DECK_SIZE = 20;

export default async function CaptionsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: votes, error } = await supabase
    .from("photo_votes")
    .select("image_id")
    .eq("user_id", user.id)
    .in("image_id", PHOTOS.map((photo) => photo.imageId));
  if (error) console.error("Could not load your photo votes:", error.message);

  const voted = new Set((votes ?? []).map((vote) => vote.image_id));
  const cards = PHOTOS.filter((photo) => !voted.has(photo.imageId)).slice(0, DECK_SIZE);

  return (
    <main className="deck-page">
      <p className="eyebrow">Photo captions</p>
      <h1>Keep it or skip it?</h1>
      {error ? (
        <div className="data-notice" role="alert">
          Voting is unavailable right now. Run supabase/setup.sql in the Supabase SQL editor, then refresh.
        </div>
      ) : (
        <PhotoDeck cards={cards} />
      )}
    </main>
  );
}
