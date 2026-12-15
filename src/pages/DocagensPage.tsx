import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Camera, Droplets, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/components/AuthProvider";
import { useLanchas, useManutencoesPeriodicas } from "@/hooks/useFleetData";
import { useCriarDocagem, useDocagens } from "@/hooks/useDocagens";
import { cn } from "@/lib/utils";
import { CHECKLIST_PADRAO, VOLUME_ESTIMADO_L, fmtData, fmtHora, fmtNumero, statusDocagem } from "@/lib/docagem";

type Nova = { lancha_id: string; data_prevista: string; hora_prevista_inicio: string; hora_prevista_fim: string };

export default function DocagensPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: docagens = [], isLoading } = useDocagens();
  const { data: lanchas = [] } = useLanchas();
  const { data: periodicas = [] } = useManutencoesPeriodicas();
  const criar = useCriarDocagem();
  const [nova, setNova] = useState<Nova | null>(null);

  const emAberto = (lanchaId: string) =>
    docagens.find((d) => d.lancha_id === lanchaId && !d.cancelada && !d.relato_enviado_em);

  // A periódica de Docagem vem do WebPilot; aqui ela só orienta o que programar.
  const vencimentos = useMemo(
    () => periodicas
      .filter((p) => p.tipo_nome === "Docagem")
      .sort((a, b) => (a.proxima_data ?? "9999").localeCompare(b.proxima_data ?? "9999")),
    [periodicas],
  );

  const comVolume = docagens.filter((d) => !d.cancelada && d.volume_litros != null);
  const volumeMedio = comVolume.length
    ? comVolume.reduce((s, d) => s + Number(d.volume_litros), 0) / comVolume.length
    : null;
  const volumeMaximo = comVolume.length ? Math.max(...comVolume.map((d) => Number(d.volume_litros))) : null;

  function abrirNova(lanchaId = "") {
    setNova({ lancha_id: lanchaId, data_prevista: "", hora_prevista_inicio: "07:00", hora_prevista_fim: "17:00" });
  }

  function criarDocagem() {
    if (!nova?.lancha_id || !nova.data_prevista) {
      toast.error("Escolha a lancha e a data prevista");
      return;
    }
    criar.mutate(
      {
        lancha_id: nova.lancha_id,
        data_prevista: nova.data_prevista,
        hora_prevista_inicio: nova.hora_prevista_inicio || null,
        hora_prevista_fim: nova.hora_prevista_fim || null,
        // o habitual já vem preenchido: conferência marcada e o relato para a CODGEP
        checklist: CHECKLIST_PADRAO,
        relato_enviado_para: "CODGEP",
        criado_por: user?.email ?? null,
      },
      {
        onSuccess: (id) => { setNova(null); navigate(`/docagens/${id}`); },
        onError: (e) => toast.error(`Não criou: ${e instanceof Error ? e.message : String(e)}`),
      },
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Docagens</h1>
          <p className="text-sm text-accent">Docagem no cais com bacia de contenção — registro para a Companhia Docas do Ceará</p>
        </div>
        <Button onClick={() => abrirNova()}>
          <Plus className="h-4 w-4 mr-2" /> Nova docagem
        </Button>
      </div>

      {vencimentos.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Docagem periódica</CardTitle>
          </CardHeader>
          <CardContent className="divide-y">
            {vencimentos.map((p) => {
              const aberta = emAberto(p.lancha_id);
              const vencida = p.dias_restantes != null && p.dias_restantes < 0;
              return (
                <div key={p.lancha_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="font-medium">{p.lancha_nome}</p>
                    <p className="text-xs text-muted-foreground">
                      Última em {fmtData(p.ultima_data)} · vencimento em {fmtData(p.proxima_data)}
                      {p.dias_restantes != null && (
                        <span className={cn("ml-1 font-medium", vencida ? "text-status-danger" : p.dias_restantes <= 10 ? "text-status-warn" : "")}>
                          {vencida ? `(vencida há ${Math.abs(p.dias_restantes)} dias)` : `(em ${p.dias_restantes} dias)`}
                        </span>
                      )}
                    </p>
                  </div>
                  {aberta ? (
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/docagens/${aberta.id}`}>Abrir a de {fmtData(aberta.data_prevista)}</Link>
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => abrirNova(p.lancha_id)}>Programar</Button>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {comVolume.length > 0 && (
        <p className="text-sm text-muted-foreground">
          <Droplets className="mr-1 inline h-4 w-4 align-[-3px]" />
          Volume retirado: média de <strong className="text-foreground">{fmtNumero(volumeMedio)} L</strong> e máximo de{" "}
          {fmtNumero(volumeMaximo)} L em {comVolume.length} {comVolume.length === 1 ? "docagem" : "docagens"}.
          O plano estimou até {fmtNumero(VOLUME_ESTIMADO_L)} L por operação.
        </p>
      )}

      {isLoading ? (
        <p className="text-muted-foreground">Carregando…</p>
      ) : docagens.length === 0 ? (
        <Card>
          <CardContent className="space-y-2 py-8 text-center">
            <p className="font-medium">Nenhuma docagem registrada ainda.</p>
            <p className="mx-auto max-w-md text-sm text-muted-foreground">
              Crie a docagem com a lancha e a data prevista, envie a solicitação à CDC e, no dia,
              preencha cada etapa com as fotos. No fim, o relatório sai pronto para a CODGEP.
            </p>
            <Button className="mt-2" onClick={() => abrirNova()}>
              <Plus className="h-4 w-4 mr-2" /> Nova docagem
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {docagens.map((d) => {
            const status = statusDocagem(d);
            const fotos = d.anexos.filter((a) => !["mtr", "certificado", "documento"].includes(a.etapa)).length;
            const realizada = d.inicio_operacao ? d.inicio_operacao.slice(0, 10) : null;
            return (
              <Link
                key={d.id}
                to={`/docagens/${d.id}`}
                className={cn("block rounded-lg border bg-card p-4 shadow-sm transition-shadow hover:shadow-md", d.cancelada && "opacity-60")}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{d.lancha?.nome ?? "—"}</p>
                    <p className="text-sm text-muted-foreground">
                      {realizada ? fmtData(realizada) : `Prevista para ${fmtData(d.data_prevista)}`}
                      {!realizada && d.hora_prevista_inicio && ` · ${fmtHora(d.hora_prevista_inicio)}`}
                    </p>
                  </div>
                  <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium", status.classe)}>{status.rotulo}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span><Droplets className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />{d.volume_litros != null ? `${fmtNumero(d.volume_litros)} L` : "volume —"}</span>
                  <span><Camera className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />{fotos} {fotos === 1 ? "foto" : "fotos"}</span>
                  {d.mtr_numero && <span>MTR {d.mtr_numero}</span>}
                  {(d.houve_vazamento || d.houve_suspensao) && <span className="font-medium text-status-warn">com ocorrência</span>}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <Dialog open={!!nova} onOpenChange={(v) => !v && setNova(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Nova docagem</DialogTitle>
          </DialogHeader>
          {nova && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>Lancha</Label>
                <Select value={nova.lancha_id} onValueChange={(v) => setNova({ ...nova, lancha_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Selecionar…" /></SelectTrigger>
                  <SelectContent>
                    {lanchas.map((l) => <SelectItem key={l.id} value={l.id}>{l.nome}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Data prevista</Label>
                <Input type="date" value={nova.data_prevista} onChange={(e) => setNova({ ...nova, data_prevista: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Início previsto</Label>
                  <Input type="time" value={nova.hora_prevista_inicio} onChange={(e) => setNova({ ...nova, hora_prevista_inicio: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label>Término previsto</Label>
                  <Input type="time" value={nova.hora_prevista_fim} onChange={(e) => setNova({ ...nova, hora_prevista_fim: e.target.value })} />
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setNova(null)}>Cancelar</Button>
            <Button onClick={criarDocagem} disabled={criar.isPending}>Criar e abrir</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
