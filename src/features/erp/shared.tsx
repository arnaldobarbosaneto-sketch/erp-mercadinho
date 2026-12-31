import { ehErroDeRede } from './fila';
import type { ReactNode } from 'react';
import { LoaderCircle, Search, PackageOpen } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function erro(error: unknown) {
  toast.error(error instanceof Error ? error.message : String(error));
}

export function PageHeading({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return (
    <div className="page-heading">
      <div className="min-w-0">
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children}
    </div>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder = 'Buscar por nome...',
  autoFocus,
  children,
  id,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="relative flex items-center gap-2">
      <Search className="absolute left-3 size-4 text-muted-foreground" />
      <Input
        className="h-11 bg-card pl-10 md:h-10"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus={autoFocus}
        id={id}
      />
      {children}
    </div>
  );
}

export function Empty({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-52 flex-col items-center justify-center px-4 py-10 text-center">
      <div className="mb-4 rounded-full bg-muted p-4">
        <PackageOpen className="size-7 text-muted-foreground" />
      </div>
      <h3 className="font-medium">{title}</h3>
      {description && <p className="mt-2 max-w-sm text-sm text-muted-foreground">{ehErroDeRede(description) ? 'Sem internet. Confira a conexão: o sistema tenta de novo sozinho.' : description}</p>}
      {children && <div className="mt-5">{children}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg bg-card sm:max-w-lg">
        <DialogTitle className="pr-8 text-xl">{title}</DialogTitle>
        <DialogDescription className={description ? '' : 'sr-only'}>{description ?? title}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid min-w-0 gap-2 text-sm font-medium">{label}{children}</label>;
}

export function Submit({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <Button className="h-11 w-full md:h-10" type="submit" disabled={busy}>
      {busy && <LoaderCircle className="animate-spin" />}
      {busy ? 'Salvando...' : children}
    </Button>
  );
}

export function Loading() {
  return (
    <div className="flex min-h-72 items-center justify-center text-muted-foreground">
      <LoaderCircle className="mr-3 size-5 animate-spin" />
      Carregando...
    </div>
  );
}

export function Back({ children }: { children: ReactNode }) {
  return <div className="mb-5">{children}</div>;
}
