"use client";

import { useState } from "react";
import Image from "next/image";
import { Icon } from "@/components/icon";
import { Modal } from "@/components/modal";
import { useDemo } from "@/components/demo-provider";
import type { ProfilePost } from "@/types/user.types";

export function ProfileGrid({ posts, isOwner, onDeleted }: {
  posts: ProfilePost[];
  isOwner: boolean;
  onDeleted: (id: string) => void;
}) {
  const { deletePost } = useDemo();
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const post = posts.find((item) => item.id === openId);
  const close = () => { setOpenId(null); setConfirming(false); setError(""); };
  const remove = async () => {
    if (!post || busy) return;
    setBusy(true);
    try { await deletePost(post.id); onDeleted(post.id); close(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Could not delete photo."); }
    finally { setBusy(false); }
  };
  return <>
    <div className="profile-grid">
      {posts.map((item, index) => (
        <button aria-label={`Open photo ${index + 1}`} className="profile-tile" key={item.id} onClick={() => setOpenId(item.id)} type="button">
          <Image alt="" src={item.imageUrl} fill unoptimized loading="lazy" style={{ objectFit: "cover" }} />
        </button>
      ))}
    </div>
    {post && <Modal className="post-modal" label="Photo" onClose={close}>
      <button aria-label="Close" className="icon-button post-modal-close" onClick={close} type="button"><Icon name="close" /></button>
      <div className="post-modal-body">
        {/* The profile endpoint supplies thumbnails, so it cannot populate a full post card. */}
        <div role="img" aria-label="Profile photo post" className="post-image" style={{ backgroundImage: `url("${post.imageUrl}")` }} />
        {isOwner && <button disabled={busy} className="btn btn-secondary" onClick={() => confirming ? void remove() : setConfirming(true)}>{confirming ? "Confirm delete" : "Delete photo"}</button>}
        {error && <p className="form-message form-error">{error}</p>}
      </div>
    </Modal>}
  </>;
}
