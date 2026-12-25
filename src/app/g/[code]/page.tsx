import { GroupOrder } from "@/ui/GroupOrder";

export default async function GroupPage({ params }: { params: Promise<{ code: string }> }) {
  return <GroupOrder code={(await params).code} />;
}
