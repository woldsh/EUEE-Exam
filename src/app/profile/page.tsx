import { Suspense } from "react";
import { ProfileClient } from "@/components/profile/profile-client";
import { LoadingState } from "@/components/ui/states";

export default function ProfilePage() {
  return (
    <Suspense fallback={<div className="page-wrap ref-page-wrap"><LoadingState label="Loading your profile…" /></div>}>
      <div className="page-wrap ref-page-wrap">
        <ProfileClient />
      </div>
    </Suspense>
  );
}
