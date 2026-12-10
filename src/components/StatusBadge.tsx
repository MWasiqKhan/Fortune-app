export function StatusBadge({ status, refunded }: { status: string; refunded?: boolean }) {
  if (status === "SUCCEEDED") return <span className="badge bg-green-100 text-green-800">Done</span>;
  if (status === "RUNNING") return <span className="badge bg-blue-100 text-blue-800">Running</span>;
  return <span className="badge bg-red-100 text-red-800">Failed{refunded ? " · refunded" : ""}</span>;
}
