import { APP } from '@/lib/config';

/** Logo da clínica (vetorizada), pintada com a cor do texto via máscara: leve e sempre nítida. */
export function Logo({ tipo = 'nome', className }: { tipo?: 'nome' | 'completa' | 'rosto'; className?: string }) {
  return <span role="img" aria-label={APP.marca} className={`logo logo-${tipo}${className ? ` ${className}` : ''}`} />;
}
