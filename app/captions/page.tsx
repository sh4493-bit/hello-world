import { redirect } from "next/navigation";

// The photo deck now lives on the home page; keep old /captions links working.
export default function CaptionsPage() {
  redirect("/");
}
