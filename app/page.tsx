import Link from "next/link";
import CaptionForm from "@/app/components/caption-form";
import PhotoFeed from "@/app/components/photo-feed";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function Home() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError && authError.name !== "AuthSessionMissingError") {
    throw new Error(`Could not verify the current session: ${authError.message}`);
  }

  return (
    <main className="community-page">
      <section className="feed-top" aria-labelledby="feed-title">
        <h1 id="feed-title">Keep it or skip it?</h1>
        <p className="feed-intro">
          Is the caption funny? Press <b>Keep</b> if yes or <b>Skip</b> if no, and the next photo appears.
          You can also drag the photo or use your arrow keys.
        </p>
        <PhotoFeed userId={user?.id} />
        <a className="jump-link" href="#make-a-caption">Caption your own photo <span aria-hidden="true">↓</span></a>
      </section>

      <section className="create-section" id="make-a-caption">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Your turn</p>
            <h2>Caption your own photo</h2>
          </div>
          <p>Upload a photo and the AI will write a caption for it.</p>
        </div>
        {user ? (
          <CaptionForm />
        ) : (
          <div className="sign-in-prompt">
            <p>Sign in to upload a photo and vote on captions.</p>
            <Link className="primary-button" href="/login">Sign in or join</Link>
          </div>
        )}
      </section>
    </main>
  );
}
