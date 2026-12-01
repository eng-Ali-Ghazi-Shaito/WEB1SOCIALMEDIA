import { SocialShell } from "@/components/social-shell";
import { DemoProvider } from "@/components/demo-provider";

export default function SocialLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return <DemoProvider><SocialShell>{children}</SocialShell></DemoProvider>;
}
