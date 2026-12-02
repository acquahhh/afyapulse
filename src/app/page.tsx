import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/session";
import { ROLE_HOME } from "@/lib/auth/roles";

export default async function Home() {
  const profile = await getCurrentProfile();
  redirect(profile ? ROLE_HOME[profile.role] : "/login");
}
