import { PageLoadingSkeleton } from "@/components/state-views";

export default function PayLoading() {
  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <PageLoadingSkeleton />
    </div>
  );
}
