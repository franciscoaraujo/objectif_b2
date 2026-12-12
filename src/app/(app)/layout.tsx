import { redirect } from "next/navigation";
import { currentUser } from "@clerk/nextjs/server";
import { getProfile } from "@/lib/profile";
import { MobileTopBar, NavigationBar, NavigationDrawer, NavigationRail } from "@/components/navigation";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/sign-in");

  // Sem perfil (primeiro acesso), redireciona para /comecar.
  await getProfile();

  const email = user.emailAddresses[0]?.emailAddress ?? "";

  return (
    <div className="flex min-h-dvh">
      <NavigationRail />
      <NavigationDrawer email={email} />
      <div className="min-w-0 flex-1">
        <MobileTopBar />
        <main className="px-4 pt-6 pb-28 md:px-8 md:pt-10 md:pb-12">
          <div className="mx-auto w-full max-w-5xl">{children}</div>
        </main>
      </div>
      <NavigationBar />
    </div>
  );
}

