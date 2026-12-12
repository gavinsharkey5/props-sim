import ArchiveDetail from "@/components/archive/ArchiveDetail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ArchiveDetail id={(await params).id} />;
}
