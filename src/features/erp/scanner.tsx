import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { Modal } from './shared';

const hints = new Map([
  [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.CODE_128, BarcodeFormat.ITF]],
]);

export function Scanner({
  open,
  onClose,
  onRead,
}: {
  open: boolean;
  onClose: () => void;
  onRead: (codigo: string) => void;
}) {
  // o vídeo só existe depois que o Dialog monta, por isso ref por estado
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const onReadRef = useRef(onRead);
  onReadRef.current = onRead;

  useEffect(() => {
    if (!video) return;
    setFalha(null);
    let ativo = true;
    let controls: IScannerControls | undefined;
    new BrowserMultiFormatReader(hints)
      .decodeFromConstraints({ video: { facingMode: 'environment' } }, video, (result, _err, c) => {
        if (result && ativo) {
          ativo = false;
          c.stop();
          onReadRef.current(result.getText());
        }
      })
      .then((c) => {
        controls = c;
        if (!ativo) c.stop();
      })
      .catch(() => setFalha('Não foi possível abrir a câmera. Confira se o navegador tem permissão para usá-la.'));
    return () => {
      ativo = false;
      controls?.stop();
    };
  }, [video]);

  return (
    <Modal open={open} onClose={onClose} title="Ler código de barras" description="Aponte a câmera para o código.">
      {falha ? (
        <p className="text-sm text-destructive">{falha}</p>
      ) : (
        <video ref={setVideo} className="aspect-[4/3] w-full rounded-md bg-black object-cover" muted playsInline />
      )}
    </Modal>
  );
}
