import { useEffect, useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

// no programa do Windows, a janela confirm() nativa deixa os campos sem aceitar digitação (nem o leitor de código) depois que fecha:
// por isso a confirmação é desenhada dentro do sistema
type Pedido = { texto: string; ok: string; resolver: (sim: boolean) => void };
let abrir: ((p: Pedido) => void) | null = null;

/** Pergunta Sim/Não dentro do sistema. Resolve true se a pessoa confirmar. */
export function confirmar(texto: string, ok = 'Confirmar'): Promise<boolean> {
  if (!abrir) return Promise.resolve(window.confirm(texto)); // shortcut: antes da tela montar, usa a nativa; só acontece em teste
  return new Promise((resolver) => abrir!({ texto, ok, resolver }));
}

export function Confirmacoes() {
  const [pedido, setPedido] = useState<Pedido | null>(null);
  useEffect(() => {
    abrir = setPedido;
    return () => void (abrir = null);
  }, []);
  const responder = (sim: boolean) => {
    pedido?.resolver(sim);
    setPedido(null);
  };
  return (
    <AlertDialog open={!!pedido} onOpenChange={(aberto) => !aberto && responder(false)}>
      <AlertDialogContent>
        <AlertDialogTitle>Confirmar</AlertDialogTitle>
        <AlertDialogDescription className="text-base text-foreground">{pedido?.texto}</AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11" onClick={() => responder(false)}>
            Cancelar
          </AlertDialogCancel>
          <AlertDialogAction className="h-11" onClick={() => responder(true)}>
            {pedido?.ok}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
