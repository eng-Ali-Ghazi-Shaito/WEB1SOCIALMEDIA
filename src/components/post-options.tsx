"use client";

import Link from "next/link";
import { useState } from "react";
import { useDemo } from "@/components/demo-provider";
import { Modal } from "@/components/modal";
import type { DemoPost } from "@/data/demo-content";

export function PostOptions({
  onClose,
  post,
  profileHref,
}: {
  onClose: () => void;
  post: DemoPost;
  profileHref: string;
}) {
  const { deletePost, me } = useDemo();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const isOwner = post.author.username === me?.username;

  return (
    <Modal label="Post options" onClose={onClose}>
      <div className="modal-sheet">
        {confirming ? (
          <>
            <header>
              <h2>Delete post?</h2>
              <p>Are you sure you want to delete this post?</p>
            </header>
            <button
              className="modal-row modal-row-danger"
              onClick={() => { setError(""); void deletePost(post.id).catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : "Could not delete this post.")); }}
              type="button"
            >
              Delete
            </button>
            {error && <p className="form-message form-error">{error}</p>}
          </>
        ) : isOwner ? (
          <button
            className="modal-row modal-row-danger"
            onClick={() => setConfirming(true)}
            type="button"
          >
            Delete
          </button>
        ) : (
          <Link className="modal-row" href={profileHref}>
            Go to profile
          </Link>
        )}
        <button className="modal-row" onClick={onClose} type="button">
          Cancel
        </button>
      </div>
    </Modal>
  );
}
