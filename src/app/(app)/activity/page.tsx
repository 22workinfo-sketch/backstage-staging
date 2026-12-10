import { redirect } from "next/navigation";

export default function ActivityPage() {
  redirect("/statistics?tab=members");
}
