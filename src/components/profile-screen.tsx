"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/avatar";
import { useDemo } from "@/components/demo-provider";
import { Icon } from "@/components/icon";
import { MobileTopBar } from "@/components/mobile-top-bar";
import { MoreMenu } from "@/components/more-menu";
import { ProfileGrid } from "@/components/profile-grid";
import { apiRequest } from "@/lib/api-client";
import type { UserProfile } from "@/types/user.types";

export function ProfileScreen({ username }: { username: string }) {
  const { me, toggleFollow } = useDemo();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void apiRequest<UserProfile>(`/api/users/${encodeURIComponent(username.toLowerCase())}`)
      .then((value) => { if (active) setProfile(value); })
      .catch((requestError: unknown) => { if (active) setError(requestError instanceof Error ? requestError.message : "Profile could not be loaded."); });
    return () => { active = false; };
  }, [username]);

  if (error || !profile) {
    return <div className="empty-state profile-missing"><h1>{error ? "Profile unavailable" : "Loading profile…"}</h1><p>{error}</p><Link className="text-link" href="/feed">Go back to MACGRAM</Link></div>;
  }
  const isSelf = profile.id === me?.id;
  const userPosts = profile.posts;
  const loadMore = async () => {
    if (!profile.nextCursor || busy) return;
    setBusy(true);
    try {
      const page = await apiRequest<UserProfile>(`/api/users/${encodeURIComponent(username)}?cursor=${encodeURIComponent(profile.nextCursor)}`);
      setProfile((current) => current ? { ...page, posts: [...current.posts, ...page.posts] } : page);
    } catch (failure) { setActionError(failure instanceof Error ? failure.message : "Could not load more photos."); }
    finally { setBusy(false); }
  };
  const follow = async () => {
    if (profile.isFollowing === null || busy) return;
    setBusy(true);
    const following = !profile.isFollowing;
    try {
      await toggleFollow(profile.id, profile.isFollowing);
      setProfile((current) => current ? { ...current, isFollowing: following, followerCount: current.followerCount + (following ? 1 : -1) } : current);
      setActionError("");
    } catch (requestError) { setActionError(requestError instanceof Error ? requestError.message : "Could not update follow status."); }
    finally { setBusy(false); }
  };

  return <>
    <MobileTopBar action={isSelf ? <MoreMenu placement="top-bar" /> : undefined} backHref={isSelf ? undefined : "/feed"} title={profile.username} />
    <section className="profile-screen">
      <header className="profile-header">
        <span className="profile-avatar"><Avatar name={profile.fullName} size="huge" src={profile.avatarUrl ?? ""} /></span>
        <div className="profile-title-row">
          <h2>{profile.username}</h2>
          {!isSelf && <div className="profile-actions">
            <button disabled={busy} className={`btn ${profile.isFollowing ? "btn-secondary" : "btn-primary"}`} onClick={() => void follow()} type="button">{profile.isFollowing ? "Following" : "Follow"}</button>
            <Link className="btn btn-secondary" href={`/conversations/${profile.username}`}>Message</Link>
          </div>}
        </div>
        <ul className="profile-stats">
          <li><strong>{profile.postCount.toLocaleString("en-US")}</strong> {profile.postCount === 1 ? "post" : "posts"}</li>
          <li><strong>{profile.followerCount.toLocaleString("en-US")}</strong> followers</li>
          <li><strong>{profile.followingCount.toLocaleString("en-US")}</strong> following</li>
        </ul>
        {actionError && <p className="form-message form-error">{actionError}</p>}
        <div className="profile-bio"><strong>{profile.fullName}</strong><p>{profile.bio}</p></div>
      </header>
      <div className="profile-tabs"><span className="profile-tab"><Icon name="grid" size={12} /> POSTS</span></div>
      {userPosts.length ? <ProfileGrid posts={userPosts} isOwner={isSelf} onDeleted={(id) => setProfile((current) => current ? { ...current, posts: current.posts.filter((post) => post.id !== id), postCount: current.postCount - 1 } : current)} /> : <div className="empty-state"><h2>{isSelf ? "Share photos" : "No posts yet"}</h2>{isSelf && <><p>When you share photos, they will appear on your profile.</p><Link className="text-link" href="/posts/new">Share your first photo</Link></>}</div>}
      {profile.nextCursor && <button disabled={busy} className="btn btn-secondary" onClick={() => void loadMore()}>Load more photos</button>}
    </section>
  </>;
}
