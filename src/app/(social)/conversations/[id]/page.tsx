import { Suspense } from "react";
import { ConversationRoute } from "@/components/conversation-route";
import { RouteFallback } from "@/components/route-fallback";

export default function ConversationPage() {
  return (
    <Suspense fallback={<RouteFallback label="conversation" />}>
      <ConversationRoute />
    </Suspense>
  );
}
