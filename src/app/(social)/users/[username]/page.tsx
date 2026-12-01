import { Suspense } from "react";
import { ProfileRoute } from "@/components/profile-route";
import { RouteFallback } from "@/components/route-fallback";

export default function UserProfilePage() {
  return (
    <Suspense fallback={<RouteFallback label="profile" />}>
      <ProfileRoute />
    </Suspense>
  );
}
