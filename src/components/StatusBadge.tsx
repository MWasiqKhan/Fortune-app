import { Badge } from "./ui/Badge";

export function StatusBadge({ status, refunded }: { status: string; refunded?: boolean }) {
  if (status === "SUCCEEDED") return <Badge tone="success">Done</Badge>;
  if (status === "RUNNING") return <Badge tone="info">Running</Badge>;
  return <Badge tone="danger">Failed{refunded ? " · refunded" : ""}</Badge>;
}
