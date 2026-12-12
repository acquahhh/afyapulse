import { BrandMark } from "@/components/brand";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="bg-ground grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-[400px]">
        <div className="mb-8 flex flex-col items-center gap-4 text-center">
          <BrandMark size={64} />
          <div>
            <p className="text-2xl font-semibold tracking-[-0.015em]">
              <span className="text-brand-navy">Afya</span>
              <span className="text-brand-teal">Pulse Check</span>
            </p>
            <p className="text-muted-foreground mt-1 text-sm">Healthier People. Stronger Communities.</p>
          </div>
        </div>
        <section className="panel p-6 sm:p-8">
          <h1 className="text-lg font-semibold">Sign in</h1>
          <p className="text-muted-foreground mt-1 mb-6 text-sm">Use your hospital staff account.</p>
          <LoginForm next={next} />
        </section>
        <p className="text-muted-foreground mt-6 text-center text-xs">
          No account yet? Your hospital administrator can add you.
        </p>
      </div>
    </main>
  );
}
