"use client";

import { useRef, useState, type PointerEvent } from "react";
import { votePhotoAction } from "@/app/actions";

export type PhotoCard = {
  imageId: string;
  url: string;
  captionId: string | null;
  caption: string | null;
};

type Vote = "up" | "down";

const SWIPE_DISTANCE = 100;
const EXIT_MS = 300;

export default function PhotoDeck({ cards }: { cards: PhotoCard[] }) {
  // Hold the deck steady even if the server sends a fresh list mid-session.
  const [deck] = useState(cards);
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState<Vote | null>(null);
  const [dragX, setDragX] = useState(0);
  const [message, setMessage] = useState("");
  const dragStart = useRef<number | null>(null);

  const card = deck[index];
  const next = deck[index + 1];

  if (!card) {
    return (
      <div className="empty-state">
        {deck.length === 0 ? "No new photos to rate right now." : "That's the whole stack."}{" "}
        {/* A full reload resets the deck with the next unrated photos. */}
        <button className="text-button" type="button" onClick={() => window.location.reload()}>
          Check for more
        </button>
      </div>
    );
  }

  async function vote(value: Vote) {
    if (leaving) return;
    setLeaving(value);
    setDragX(0);
    setMessage("");

    try {
      const [result] = await Promise.all([
        votePhotoAction(card.imageId, card.captionId, value),
        new Promise((resolve) => setTimeout(resolve, EXIT_MS)),
      ]);
      if (result.success) setIndex((current) => current + 1);
      else setMessage(result.message);
    } catch {
      setMessage("Your vote couldn't be saved. Please try again.");
    }
    setLeaving(null);
  }

  function startDrag(event: PointerEvent<HTMLElement>) {
    if (leaving) return;
    dragStart.current = event.clientX;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    if (dragStart.current !== null) setDragX(event.clientX - dragStart.current);
  }

  function endDrag(event: PointerEvent<HTMLElement>) {
    if (dragStart.current === null) return;
    const distance = event.clientX - dragStart.current;
    dragStart.current = null;
    if (distance > SWIPE_DISTANCE) vote("up");
    else if (distance < -SWIPE_DISTANCE) vote("down");
    else setDragX(0);
  }

  return (
    <div className="deck">
      <article
        key={card.imageId}
        className={`deck-card${leaving ? ` is-leaving-${leaving}` : ""}${dragX ? " is-dragging" : ""}`}
        style={dragX ? { transform: `translateX(${dragX}px) rotate(${dragX / 20}deg)` } : undefined}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={() => {
          dragStart.current = null;
          setDragX(0);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- photo hosts vary by row */}
        <img src={card.url} alt={card.caption ?? "Photo to rate"} draggable={false} />
        {card.caption ? <p>{card.caption}</p> : null}
      </article>

      <div className="deck-actions">
        <button type="button" onClick={() => vote("down")} disabled={Boolean(leaving)}>
          <span aria-hidden="true">←</span> Skip
        </button>
        <span>{index + 1} / {deck.length}</span>
        <button type="button" onClick={() => vote("up")} disabled={Boolean(leaving)}>
          Keep <span aria-hidden="true">→</span>
        </button>
      </div>
      <p className="action-message" aria-live="polite">{message}</p>

      {/* eslint-disable-next-line @next/next/no-img-element -- preload only */}
      {next ? <img src={next.url} alt="" hidden /> : null}
    </div>
  );
}
