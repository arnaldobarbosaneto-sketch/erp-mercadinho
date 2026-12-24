import { useEffect, useRef, useState } from 'react';
import type { IScannerControls } from '@zxing/browser';
import { Button } from '@/components/ui/button';
import { Modal } from './shared';

// o leitor (pesado) só baixa quando a câmera abre; o Shell também o baixa em segundo plano para funcionar sem internet
export const carregarLeitor = () => Promise.all([import('@zxing/browser'), import('@zxing/library')]);

/** No modo contínuo, o mesmo código lido de novo em menos de 1,5 s é o mesmo produto ainda na frente da câmera. */
export function leituraNova(codigo: string, agora: number, ultima: { codigo: string; quando: number } | null) {
  return !ultima || ultima.codigo !== codigo || agora - ultima.quando > 1500;
}

export function Scanner({
  open,
  onClose,
  onRead,
  continuo,
}: {
  open: boolean;
  onClose: () => void;
  onRead: (codigo: string) => void;
  /** Câmera fica aberta lendo um produto atrás do outro; mostra o texto aqui embaixo e o botão Pronto. */
  continuo?: string;
}) {
  // o vídeo só existe depois que o Dialog monta, por isso ref por estado
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const onReadRef = useRef(onRead);
  onReadRef.current = onRead;
  const seguir = continuo !== undefined;

  useEffect(() => {
    if (!video) return;
    setFalha(null);
    let ativo = true;
    let controls: IScannerControls | undefined;
    let ultima: { codigo: string; quando: number } | null = null;
    carregarLeitor()
      .then(([{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }]) => {
        if (!ativo) return;
        const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.CODE_128, BarcodeFormat.ITF]]]);
        return new BrowserMultiFormatReader(hints).decodeFromConstraints({ video: { facingMode: 'environment' } }, video, (result, _err, c) => {
          if (!result || !ativo) return;
          const codigo = result.getText();
          if (seguir) {
            if (!leituraNova(codigo, Date.now(), ultima)) return;
            ultima = { codigo, quando: Date.now() };
          } else {
            ativo = false;
            c.stop();
          }
          navigator.vibrate?.(60);
          onReadRef.current(codigo);
        });
      })
      .then((c) => {
        controls = c;
        if (!ativo) c?.stop();
      })
      .catch(() => setFalha('Não foi possível abrir a câmera. Confira se o navegador tem permissão para usá-la.'));
    return () => {
      ativo = false;
      controls?.stop();
    };
  }, [video, seguir]);

  return (
    <Modal open={open} onClose={onClose} title="Ler código de barras" description={seguir ? 'Passe um produto atrás do outro na frente da câmera.' : 'Aponte a câmera para o código.'}>
      {falha ? (
        <p className="text-sm text-destructive">{falha}</p>
      ) : (
        <video ref={setVideo} className="aspect-[4/3] w-full rounded-md bg-black object-cover" muted playsInline />
      )}
      {seguir && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium" aria-live="polite">
            {continuo}
          </p>
          <Button className="h-12 px-6" onClick={onClose}>
            Pronto
          </Button>
        </div>
      )}
    </Modal>
  );
}
