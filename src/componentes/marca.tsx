import clsx from "clsx";

/** Símbolo e nome do escritório, nas proporções do logo oficial (peam.adv.br). */
export const Simbolo = ({ className }: { className?: string }) => (
  <svg viewBox="49 32 158 192" aria-hidden className={className} fill="currentColor"><rect x="49" y="32" width="31" height="192" rx="7"/><rect x="91" y="32" width="116" height="32" rx="7"/><rect x="91" y="74" width="116" height="32" rx="7"/><rect x="91" y="116" width="116" height="32" rx="7"/><rect x="91" y="159" width="31" height="65" rx="7"/><rect x="133" y="159" width="31" height="65" rx="7"/><rect x="175" y="159" width="32" height="65" rx="7"/></svg>
);
export function Marca({ nome, grande }: { nome: string; grande?: boolean }) {
  const [, principal, resto] = nome.match(/^(.*?)\s+(advogados\b.*)$/i) ?? [null, nome, ""];
  return (
    <span className={clsx("flex items-center text-white", grande ? "gap-5" : "gap-3")}>
      <Simbolo className={clsx("shrink-0 text-areia-clara", grande ? "h-20" : "h-10")} />
      <span className="font-titulo leading-none font-medium uppercase">
        <span className={clsx("block", grande ? "text-3xl tracking-wide" : "text-[15px] leading-tight tracking-wide")}>{principal}</span>
        {resto && <span className={clsx("block text-areia-clara", grande ? "mt-2 text-sm tracking-[0.2em]" : "mt-1 text-[9.5px] tracking-[0.13em]")}>{resto}</span>}
      </span>
    </span>
  );
}
