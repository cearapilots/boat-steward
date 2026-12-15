import { useRef, useState } from "react";
import { Camera, FileText, ImagePlus, Loader2, Paperclip, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAtualizarLegenda, useEnviarAnexo, useExcluirAnexo } from "@/hooks/useDocagens";
import type { DocagemAnexo, EtapaAnexo } from "@/lib/docagem";

type Props = {
  docagemId: string;
  etapa: EtapaAnexo;
  titulo: string;
  dica?: string;
  anexos: DocagemAnexo[];
  criadoPor: string | null;
  tipo: "foto" | "documento";
};

function tamanho(bytes: number | null) {
  if (!bytes) return "";
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

// Fotos e documentos de uma etapa. A foto é enviada assim que é tirada —
// não depende do "Salvar" do formulário —, e a legenda grava ao sair do campo.
export function AnexosDaEtapa({ docagemId, etapa, titulo, dica, anexos, criadoPor, tipo }: Props) {
  const camera = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const enviarAnexo = useEnviarAnexo(docagemId);
  const atualizarLegenda = useAtualizarLegenda(docagemId);
  const excluirAnexo = useExcluirAnexo(docagemId);
  const [enviando, setEnviando] = useState(0);
  const [aberto, setAberto] = useState<DocagemAnexo | null>(null);
  const [confirmando, setConfirmando] = useState(false);

  async function enviar(arquivos: FileList | null, input: HTMLInputElement | null) {
    const lista = Array.from(arquivos ?? []);
    if (input) input.value = "";
    if (lista.length === 0) return;
    setEnviando(lista.length);
    let enviados = 0;
    for (const arquivo of lista) {
      try {
        await enviarAnexo.mutateAsync({ arquivo, etapa, criadoPor });
        enviados++;
      } catch (e) {
        toast.error(`Não enviou "${arquivo.name}": ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        setEnviando((n) => n - 1);
      }
    }
    if (enviados > 0) {
      const nome = tipo === "foto" ? (enviados === 1 ? "foto enviada" : "fotos enviadas") : (enviados === 1 ? "arquivo enviado" : "arquivos enviados");
      toast.success(`${enviados} ${nome}`);
    }
  }

  function salvarLegenda(anexo: DocagemAnexo, legenda: string) {
    if ((anexo.legenda ?? "") === legenda.trim()) return;
    atualizarLegenda.mutate(
      { id: anexo.id, legenda },
      { onError: (e) => toast.error(`Legenda não salva: ${e instanceof Error ? e.message : String(e)}`) },
    );
  }

  function excluir(anexo: DocagemAnexo) {
    excluirAnexo.mutate(anexo, {
      onSuccess: () => {
        toast.success(tipo === "foto" ? "Foto excluída" : "Arquivo excluído");
        setAberto(null);
        setConfirmando(false);
      },
      onError: (e) => toast.error(`Não excluiu: ${e instanceof Error ? e.message : String(e)}`),
    });
  }

  const vazio = anexos.length === 0 && enviando === 0;

  return (
    <div className="rounded-lg border bg-slate-50 p-3 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium">
            {titulo} <span className="text-muted-foreground font-normal">({anexos.length})</span>
          </p>
          {dica && <p className="text-xs text-muted-foreground">{dica}</p>}
        </div>
        <div className="flex gap-2">
          {tipo === "foto" ? (
            <>
              <Button type="button" size="sm" onClick={() => camera.current?.click()} disabled={enviando > 0}>
                <Camera className="h-4 w-4 mr-1.5" /> Tirar foto
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => galeria.current?.click()} disabled={enviando > 0}>
                <ImagePlus className="h-4 w-4 mr-1.5" /> Galeria
              </Button>
            </>
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={() => galeria.current?.click()} disabled={enviando > 0}>
              <Paperclip className="h-4 w-4 mr-1.5" /> Anexar
            </Button>
          )}
        </div>
        <input
          ref={camera} type="file" accept="image/*" capture="environment" className="hidden"
          onChange={(e) => enviar(e.target.files, e.target)}
        />
        <input
          ref={galeria} type="file" multiple className="hidden"
          accept={tipo === "foto" ? "image/*" : "application/pdf,image/*"}
          onChange={(e) => enviar(e.target.files, e.target)}
        />
      </div>

      {vazio && (
        <p className="text-xs italic text-muted-foreground">
          {tipo === "foto" ? "Nenhuma foto ainda." : "Nenhum arquivo ainda."}
        </p>
      )}

      {tipo === "foto" && !vazio && (
        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
          {anexos.map((a) => (
            <figure key={a.id} className="space-y-1">
              <button
                type="button"
                onClick={() => { setAberto(a); setConfirmando(false); }}
                className="block w-full aspect-square overflow-hidden rounded-md border bg-white"
                title={a.legenda ?? "Abrir foto"}
              >
                {a.url
                  ? <img src={a.url} alt={a.legenda ?? titulo} loading="lazy" className="h-full w-full object-cover" />
                  : <span className="text-xs text-muted-foreground">sem link</span>}
              </button>
              {a.legenda && <figcaption className="text-[11px] leading-tight text-muted-foreground line-clamp-2">{a.legenda}</figcaption>}
            </figure>
          ))}
          {Array.from({ length: enviando }).map((_, i) => (
            <div key={`env-${i}`} className="flex aspect-square items-center justify-center rounded-md border border-dashed bg-white">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ))}
        </div>
      )}

      {tipo === "documento" && !vazio && (
        <ul className="space-y-1.5">
          {anexos.map((a) => (
            <li key={a.id} className="flex items-center gap-2 rounded-md border bg-white px-2.5 py-2 text-sm">
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <a href={a.url ?? undefined} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate hover:underline">
                {a.nome_arquivo ?? "arquivo"}
              </a>
              <span className="text-xs text-muted-foreground">{tamanho(a.tamanho_bytes)}</span>
              <Button
                type="button" size="icon" variant="ghost" className="h-7 w-7" title="Excluir"
                onClick={() => { setAberto(a); setConfirmando(true); }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
          {enviando > 0 && (
            <li className="flex items-center gap-2 px-2.5 py-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Enviando…
            </li>
          )}
        </ul>
      )}

      <Dialog open={!!aberto} onOpenChange={(v) => { if (!v) { setAberto(null); setConfirmando(false); } }}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="text-base">{titulo}</DialogTitle>
          </DialogHeader>
          {aberto && (
            <div className="space-y-3">
              {tipo === "foto" && aberto.url && (
                <img src={aberto.url} alt={aberto.legenda ?? titulo} className="max-h-[65vh] w-full rounded-md object-contain bg-black/5" />
              )}
              {tipo === "documento" && (
                <p className="text-sm">{aberto.nome_arquivo}</p>
              )}
              {tipo === "foto" && (
                <Input
                  key={aberto.id}
                  defaultValue={aberto.legenda ?? ""}
                  placeholder="Legenda (opcional): o que a foto mostra"
                  onBlur={(e) => salvarLegenda(aberto, e.target.value)}
                />
              )}
              <div className="flex justify-end gap-2">
                {confirmando ? (
                  <>
                    <Button type="button" variant="outline" size="sm" onClick={() => setConfirmando(false)}>Manter</Button>
                    <Button type="button" variant="destructive" size="sm" disabled={excluirAnexo.isPending} onClick={() => excluir(aberto)}>
                      Confirmar exclusão
                    </Button>
                  </>
                ) : (
                  <Button type="button" variant="outline" size="sm" onClick={() => setConfirmando(true)}>
                    <Trash2 className="h-4 w-4 mr-1.5" /> Excluir
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
