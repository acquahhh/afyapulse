import Image from "next/image";
import { cn } from "@/lib/utils";

/** The AfyaPulse Check heart-and-phone logo. */
export function BrandMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <Image
      src="/brand/afyapulse-mark.png"
      alt=""
      width={Math.round(size * 1.223)}
      height={size}
      className={cn("shrink-0", className)}
      priority
    />
  );
}

/** Logo plus the two-colour name, as on the AfyaPulse Check website. */
export function BrandLockup({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <BrandMark size={size} />
      <span className="text-[17px] leading-none font-semibold tracking-[-0.01em]">
        <span className="text-brand-navy">Afya</span>
        <span className="text-brand-teal">Pulse Check</span>
      </span>
    </span>
  );
}
