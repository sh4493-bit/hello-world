import PhotoDeck, { type PhotoCard } from "@/app/captions/photo-deck";
import photos from "@/app/captions/photos.json";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// photos.json holds public photos, each with its most-liked public caption,
// taken from the Supabase teaching data snapshot (2026-10-19).
const PHOTOS: PhotoCard[] = photos;
const DECK_SIZE = 20;

export default async function PhotoFeed({ userId }: { userId?: string }) {
  let voted = new Set<string>();

  if (userId) {
    const supabase = await createSupabaseServerClient();
    const { data: votes, error } = await supabase
      .from("photo_votes")
      .select("image_id")
      .eq("user_id", userId)
      .in("image_id", PHOTOS.map((photo) => photo.imageId));
    if (error) {
      console.error("Could not load your photo votes:", error.message);
      return (
        <div className="data-notice" role="alert">
          Voting is unavailable right now. Run supabase/setup.sql in the Supabase SQL editor, then refresh.
        </div>
      );
    }
    voted = new Set((votes ?? []).map((vote) => vote.image_id));
  }

  const cards = PHOTOS.filter((photo) => !voted.has(photo.imageId)).slice(0, DECK_SIZE);

  // Keyed by user so signing in or out starts a fresh deck.
  return <PhotoDeck key={userId ?? "guest"} cards={cards} isSignedIn={Boolean(userId)} />;
}
