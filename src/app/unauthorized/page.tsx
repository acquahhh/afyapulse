import Link from "next/link";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/brand";

export default function Unauthorized() {
  return (
    <main className="bg-ground flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center">
      <BrandMark size={48} />
      <h1 className="text-2xl font-semibold">You don&apos;t have access to this page</h1>
      <p className="text-muted-foreground max-w-md">
        Your account can&apos;t open this area. If you think this is a mistake, contact your hospital administrator.
      </p>
      <Button asChild variant="outline">
        <Link href="/">Go to my dashboard</Link>
      </Button>
    </main>
  );
}
