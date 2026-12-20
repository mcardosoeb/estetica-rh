import { TelaCliente } from '@/telas/Cliente';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TelaCliente id={id} />;
}
