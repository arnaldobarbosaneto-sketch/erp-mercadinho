// Balança ligada no computador pelo cabo serial/USB (Toledo, Filizola, Urano e parecidas: protocolo "pede com ENQ").
// Funciona no Chrome/Edge de computador; no celular não existe porta serial.
type Porta = {
  open(o: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
};
type Serial = { requestPort(): Promise<Porta>; getPorts(): Promise<Porta[]> };
const serial = () => (navigator as Navigator & { serial?: Serial }).serial;

export const temSerial = () => typeof navigator !== 'undefined' && !!serial();

// "\x0200350\x03" (Toledo) → 0,350 kg; "  0.350kg" → 0,350; peso instável/negativo vem como I/N/S e é recusado
export function lerPesoSerial(resposta: string): number | null {
  const t = resposta.replace(/[\x00-\x1f]/g, ' ').trim();
  if (!t || /[INS]{2,}|^-/.test(t)) return null;
  const decimal = t.match(/(\d+)[.,](\d{1,3})/);
  if (decimal) return Number(`${decimal[1]}.${decimal[2]}`);
  const inteiro = t.match(/\d{5,6}/);
  return inteiro ? Number(inteiro[0]) / 1000 : null;
}

export async function pesar(baudRate = 9600): Promise<number> {
  const s = serial();
  if (!s) throw new Error('Este navegador não fala com a balança. Use o Chrome ou o Edge no computador.');
  const porta = (await s.getPorts())[0] ?? (await s.requestPort());
  await porta.open({ baudRate });
  try {
    const w = porta.writable!.getWriter();
    await w.write(new Uint8Array([0x05]));
    w.releaseLock();
    const r = porta.readable!.getReader();
    let texto = '';
    const limite = Date.now() + 1500;
    try {
      while (Date.now() < limite && !/\x03|\r|\n/.test(texto)) {
        const parte = await Promise.race([r.read(), new Promise<{ value?: undefined; done: true }>((ok) => setTimeout(() => ok({ done: true }), 400))]);
        if (parte.value) texto += new TextDecoder().decode(parte.value);
        else if (parte.done && texto) break;
      }
    } finally {
      await r.cancel().catch(() => undefined);
      r.releaseLock();
    }
    const kg = lerPesoSerial(texto);
    if (kg === null || kg <= 0) throw new Error('A balança não mandou um peso estável. Espere parar e tente de novo.');
    return kg;
  } finally {
    await porta.close().catch(() => undefined);
  }
}
