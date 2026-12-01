"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { AppearancePanel } from "@/components/appearance-panel";
import { Icon } from "@/components/icon";
import { useDemo } from "@/components/demo-provider";

// The popover attribute gives click-outside and Esc dismissal without any state.
export function MoreMenu({ placement }: { placement: "sidebar" | "top-bar" }) {
  const router = useRouter();
  const { logout } = useDemo();
  const menuId = useId();
  const [view, setView] = useState<"main" | "appearance">("main");
  const [error, setError] = useState("");

  return (
    <>
      <button
        aria-label="More"
        className={placement === "sidebar" ? "nav-link" : "icon-button"}
        popoverTarget={menuId}
        type="button"
      >
        <span className="nav-icon">
          <Icon name="menu" />
        </span>
        {placement === "sidebar" && <span className="nav-label">More</span>}
      </button>
      <div
        className={`more-popover more-popover-${placement}`}
        id={menuId}
        onToggle={(event) => {
          if (event.newState === "closed") setView("main");
        }}
        popover="auto"
      >
        {view === "appearance" ? (
          <AppearancePanel onBack={() => setView("main")} />
        ) : (
          <>
            {/* autoFocus only takes effect when returning from the panel: the closed popover can't hold focus. */}
            <button autoFocus className="more-row" onClick={() => setView("appearance")} type="button">
              <Icon name="moon" />
              Switch appearance
            </button>
            <button onClick={() => { void logout().then(() => router.push("/login")).catch((failure: unknown) => setError(failure instanceof Error ? failure.message : "Could not log out. Try again.")); }} type="button">
              Log out
            </button>
            {error && <p role="alert">{error}</p>}
          </>
        )}
      </div>
    </>
  );
}
