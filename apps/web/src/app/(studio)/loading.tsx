import { Skeleton } from "@/components/shared/ui";
export default function Loading() { return <div role="status" aria-busy="true" aria-label="Loading" style={{ display: "grid", gap: 16 }}><Skeleton h={36} w="40%" /><Skeleton h={160} /><Skeleton h={160} /></div>; }
