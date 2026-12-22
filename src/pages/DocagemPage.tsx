import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Check, ClipboardCopy, FileText, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/components/AuthProvider";
import { AnexosDaEtapa } from "@/components/docagem/AnexosDaEtapa";
import { useLanchas, useManutencoesPeriodicas } from "@/hooks/useFleetData";
import { useAnexosDocagem, useDocagem, useExcluirDocagem, useSalvarDocagem } from "@/hooks/useDocagens";
import { cn } from "@/lib/utils";
import {
  CAPACIDADE_BACIA_L, CHECKLIST_COLETA, CHECKLIST_ENCERRAMENTO, CHECKLIST_LIMPEZA, CHECKLIST_MONTAGEM,
  ESTADOS_LONA, ETAPAS_DOCUMENTO, ETAPAS_FOTO, MOTIVOS_SUSPENSAO, VOLUME_ESTIMADO_L,
  fmtData, fmtHora, fmtNumero, inputLocalParaIso, isoParaInputLocal, itemFeito, numeroBR, progressoEtapas,
  statusDocagem, textoSolicitacao,
  type Docagem, type DocagemAnexo, type EtapaAnexo, type ItemChecklist, type ProgressoEtapa,
} from "@/lib/docagem";

// Só estes campos vão no UPDATE; o resto (id, datas de registro, lancha
// aninhada) é da leitura.
const EDITAVEIS = [
  "lancha_id", "data_prevista", "hora_prevista_inicio", "hora_prevista_fim", "solicitacao_enviada_em",
  "resposta_cdc", "cdc_acompanhou", "cdc_acompanhantes", "inicio_operacao", "coleta_em", "fim_operacao",
  "checklist", "tinta", "tinta_litros", "houve_suspensao", "suspensao_motivo", "suspensao_obs",
  "houve_vazamento", "kit_mitigacao_usado", "saiu_para_area_externa", "comunicado_cdc_em", "vazamento_obs",
  "observacoes", "volume_litros", "mtr_numero", "lona_estado", "lona_obs", "relato_enviado_em",
  "relato_enviado_para", "cancelada",
] as const satisfies readonly (keyof Docagem)[];

function editaveis(d: Docagem): Partial<Docagem> {
  const campos: Partial<Docagem> = {};
  for (const k of EDITAVEIS) (campos as Record<string, unknown>)[k] = d[k];
  return campos;
}

type EstadoGravacao = "salvo" | "pendente" | "salvando" | "erro";

// ─── peças do formulário ─────────────────────────────────────────────────────
function Campo({ rotulo, dica, children, className }: { rotulo: string; dica?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label>{rotulo}</Label>
      {children}
      {dica && <p className="text-xs text-muted-foreground">{dica}</p>}
    </div>
  );
}

function CampoDataHora({ valor, onChange }: { valor: string | null; onChange: (iso: string | null) => void }) {
  return (
    // min-w-0: o campo de data e hora tem largura mínima própria, que no
    // celular empurrava a página para fora da tela.
    <div className="flex max-w-md gap-2">
      <Input type="datetime-local" className="min-w-0" value={isoParaInputLocal(valor)} onChange={(e) => onChange(inputLocalParaIso(e.target.value))} />
      <Button
        type="button" variant="outline" className="shrink-0"
        onClick={() => { const agora = new Date(); agora.setSeconds(0, 0); onChange(agora.toISOString()); }}
      >
        Agora
      </Button>
    </div>
  );
}

// Número digitado no padrão brasileiro ("4.500", "12,5"). O texto fica local
// enquanto o campo está em uso, para não reformatar no meio da digitação.
function CampoNumero({ valor, onChange, placeholder, sufixo }: {
  valor: number | null; onChange: (n: number | null) => void; placeholder?: string; sufixo?: string;
}) {
  const [texto, setTexto] = useState(valor == null ? "" : fmtNumero(valor, 1));
  const [editando, setEditando] = useState(false);
  useEffect(() => {
    if (!editando) setTexto(valor == null ? "" : fmtNumero(valor, 1));
  }, [valor, editando]);
  return (
    <div className="relative">
      <Input
        type="text" inputMode="decimal" placeholder={placeholder} value={texto}
        className={sufixo ? "pr-10" : undefined}
        onFocus={() => setEditando(true)}
        onBlur={() => setEditando(false)}
        onChange={(e) => { setTexto(e.target.value); onChange(numeroBR(e.target.value)); }}
      />
      {sufixo && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">{sufixo}</span>}
    </div>
  );
}

function ListaChecklist({ itens, marcados, onMarcar }: {
  itens: ItemChecklist[]; marcados: Record<string, boolean>; onMarcar: (chave: string, valor: boolean) => void;
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">Procedimento do plano: já vem marcado. Desmarque o que não foi feito.</p>
      {itens.map((item) => {
        const feito = itemFeito(marcados, item.chave);
        return (
          <label
            key={item.chave}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors",
              feito ? "border-status-ok/40 bg-status-ok-bg" : "border-status-warn bg-status-warn-bg",
            )}
          >
            <Checkbox
              checked={feito}
              onCheckedChange={(v) => onMarcar(item.chave, v === true)}
              className="mt-0.5 h-5 w-5"
            />
            <span className="text-sm leading-snug">
              {item.rotulo}
              {!feito && <span className="mt-0.5 block text-xs font-semibold text-status-warn">Não feito</span>}
              {feito && item.obrigatorio && (
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  Pelo plano, a limpeza só começa sem vazamentos visíveis.
                </span>
              )}
            </span>
          </label>
        );
      })}
    </div>
  );
}

function LinhaSwitch({ rotulo, dica, valor, onChange }: { rotulo: string; dica?: string; valor: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-md border bg-white p-3">
      <span className="text-sm leading-snug">
        {rotulo}
        {dica && <span className="block text-xs text-muted-foreground">{dica}</span>}
      </span>
      <Switch checked={valor} onCheckedChange={onChange} />
    </label>
  );
}

function Secao({ valor, numero, titulo, progresso, extra, children }: {
  valor: string; numero: number; titulo: string; progresso?: ProgressoEtapa; extra?: ReactNode; children: ReactNode;
}) {
  const completo = progresso && progresso.feitos === progresso.total;
  const naoFeitos = progresso?.naoFeitos ?? 0;
  return (
    <AccordionItem value={valor} className="rounded-lg border bg-card px-4 shadow-sm">
      <AccordionTrigger className="gap-3 hover:no-underline">
        <span className="flex min-w-0 items-center gap-3 text-left">
          <span className={cn(
            "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
            completo ? "bg-status-ok text-white" : "bg-slate-200 text-slate-700",
          )}>
            {completo ? <Check className="h-4 w-4" /> : numero}
          </span>
          {/* Sem truncate: título em linha única passava da tela do celular. */}
          <span className="text-base font-semibold leading-snug">{titulo}</span>
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2 pr-1">
          {extra}
          {naoFeitos > 0 && (
            <span className="rounded-full bg-status-warn-bg px-2 py-0.5 text-xs font-medium text-status-warn">
              {naoFeitos} não {naoFeitos === 1 ? "feito" : "feitos"}
            </span>
          )}
          {progresso && (
            <span className="text-xs font-normal text-muted-foreground">{progresso.feitos}/{progresso.total}</span>
          )}
        </span>
      </AccordionTrigger>
      <AccordionContent className="space-y-4 pt-1">{children}</AccordionContent>
    </AccordionItem>
  );
}

// ─── a página ────────────────────────────────────────────────────────────────
export default function DocagemPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const criadoPor = user?.email ?? null;

  const { data: docagem, isLoading, error } = useDocagem(id);
  const { data: anexos = [] } = useAnexosDocagem(id);
  const { data: lanchas = [] } = useLanchas();
  const { data: periodicas = [] } = useManutencoesPeriodicas();
  const salvar = useSalvarDocagem();
  const excluir = useExcluirDocagem();

  const [form, setForm] = useState<Docagem | null>(null);
  const formRef = useRef<Docagem | null>(null);
  const [gravacao, setGravacao] = useState<EstadoGravacao>("salvo");
  const [salvoEm, setSalvoEm] = useState<Date | null>(null);
  const timer = useRef<number | undefined>();
  const emAndamento = useRef(false);
  const pendente = useRef(false);
  // mutateAsync é estável; guardado em ref para `gravar` não mudar a cada render.
  const salvarRef = useRef(salvar.mutateAsync);
  salvarRef.current = salvar.mutateAsync;
  const [abertas, setAbertas] = useState<string[] | null>(null);
  const [verSolicitacao, setVerSolicitacao] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);

  // O formulário nasce da leitura uma vez por docagem; depois a tela é a dona
  // dos valores, e o que volta do servidor não atropela o que está sendo digitado.
  useEffect(() => {
    if (docagem && formRef.current?.id !== docagem.id) {
      formRef.current = docagem;
      setForm(docagem);
    }
  }, [docagem]);

  const gravar = useCallback(async (): Promise<void> => {
    window.clearTimeout(timer.current);
    const atual = formRef.current;
    if (!atual || emAndamento.current) return;
    emAndamento.current = true;
    pendente.current = false;
    setGravacao("salvando");
    try {
      await salvarRef.current({ id: atual.id, campos: editaveis(atual) });
      setSalvoEm(new Date());
      emAndamento.current = false;
      if (formRef.current !== atual) {
        return gravar(); // mudou durante a gravação: grava de novo
      }
      setGravacao("salvo");
    } catch (e) {
      emAndamento.current = false;
      pendente.current = true;
      setGravacao("erro");
      toast.error(`Não salvou: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, []);

  function mudar(campos: Partial<Docagem>) {
    const novo = { ...formRef.current!, ...campos };
    formRef.current = novo;
    pendente.current = true;
    setForm(novo);
    setGravacao("pendente");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void gravar(), 1500);
  }

  function marcar(chave: string, valor: boolean) {
    mudar({ checklist: { ...(formRef.current?.checklist ?? {}), [chave]: valor } });
  }

  // Fechar a aba com alteração pendente pede confirmação; sair pela tela grava na hora.
  useEffect(() => {
    const aviso = (e: BeforeUnloadEvent) => {
      if (gravacao === "pendente" || gravacao === "salvando" || gravacao === "erro") e.preventDefault();
    };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [gravacao]);
  useEffect(() => () => {
    if (pendente.current) void gravar();
  }, [gravar]);

  const progresso = useMemo(() => (form ? progressoEtapas(form, anexos) : null), [form, anexos]);

  // Abre de início a primeira etapa incompleta.
  useEffect(() => {
    if (!form || !progresso || abertas !== null) return;
    const ordem = ["planejamento", "montagem", "limpeza", "ocorrencias", "coleta", "encerramento"] as const;
    const primeira = ordem.find((k) => k !== "ocorrencias" && progresso[k].feitos < progresso[k].total);
    setAbertas([primeira ?? "encerramento"]);
  }, [form, progresso, abertas]);

  const anexosDe = (etapa: EtapaAnexo): DocagemAnexo[] => anexos.filter((a) => a.etapa === etapa);

  if (isLoading || (!form && !error)) {
    return <p className="text-muted-foreground">Carregando docagem…</p>;
  }
  if (error || !form || !progresso) {
    return (
      <div className="space-y-3">
        <p className="text-status-danger">Docagem não encontrada.</p>
        <Button variant="outline" onClick={() => navigate("/docagens")}>Voltar para Docagens</Button>
      </div>
    );
  }

  const lanchaNome = lanchas.find((l) => l.id === form.lancha_id)?.nome ?? form.lancha?.nome ?? "—";
  const status = statusDocagem(form);
  const periodica = periodicas.find((p) => p.lancha_id === form.lancha_id && p.tipo_nome === "Docagem");
  const comOcorrencia = form.houve_suspensao || form.houve_vazamento;
  const fotoEtapa = (etapa: EtapaAnexo) => ETAPAS_FOTO.find((e) => e.etapa === etapa)!;

  return (
    <div className="pb-24">
      {/* Cabeçalho */}
      <div className="mb-5 space-y-3">
        <Link to="/docagens" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Docagens
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-foreground">Docagem — {lanchaNome}</h1>
              <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", status.classe)}>{status.rotulo}</span>
            </div>
            <p className="text-sm text-accent">
              {fmtData(form.data_prevista)}
              {form.hora_prevista_inicio && ` · ${fmtHora(form.hora_prevista_inicio)}`}
              {form.hora_prevista_fim && ` às ${fmtHora(form.hora_prevista_fim)}`}
              {" · Porto de Fortaleza (Mucuripe)"}
            </p>
          </div>
          <Button asChild variant="outline" className="shrink-0">
            <Link to={`/docagens/${form.id}/relatorio`} target="_blank">
              <FileText className="h-4 w-4 mr-2" /> Relatório para a CDC
            </Link>
          </Button>
        </div>
        {form.cancelada && (
          <div className="flex items-center gap-2 rounded-md border border-status-warn bg-status-warn-bg p-3 text-sm">
            <AlertTriangle className="h-4 w-4 text-status-warn" />
            Docagem cancelada. Os dados continuam guardados.
          </div>
        )}
      </div>

      <Accordion type="multiple" value={abertas ?? []} onValueChange={setAbertas} className="space-y-3">
        {/* 1 ─ Planejamento */}
        <Secao valor="planejamento" numero={1} titulo="Planejamento e solicitação à CDC" progresso={progresso.planejamento}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Campo rotulo="Lancha">
              <Select value={form.lancha_id} onValueChange={(v) => mudar({ lancha_id: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {lanchas.map((l) => <SelectItem key={l.id} value={l.id}>{l.nome}</SelectItem>)}
                </SelectContent>
              </Select>
            </Campo>
            <Campo rotulo="Data prevista">
              <Input type="date" value={form.data_prevista} onChange={(e) => e.target.value && mudar({ data_prevista: e.target.value })} />
            </Campo>
            <Campo rotulo="Início previsto">
              <Input type="time" value={fmtHora(form.hora_prevista_inicio)} onChange={(e) => mudar({ hora_prevista_inicio: e.target.value || null })} />
            </Campo>
            <Campo rotulo="Término previsto">
              <Input type="time" value={fmtHora(form.hora_prevista_fim)} onChange={(e) => mudar({ hora_prevista_fim: e.target.value || null })} />
            </Campo>
          </div>
          {periodica && (
            <p className="text-xs text-muted-foreground">
              Periódica de docagem desta lancha: última em {fmtData(periodica.ultima_data)}
              {periodica.proxima_data && `, vencimento em ${fmtData(periodica.proxima_data)}`}
              {periodica.dias_restantes != null && periodica.dias_restantes < 0 && ` (vencida há ${Math.abs(periodica.dias_restantes)} dias)`}.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Solicitação enviada à CDC em" dica="O plano pede, antes de cada docagem, a lancha, a data e o horário previstos.">
              <div className="flex gap-2">
                <Input type="date" className="min-w-0" value={form.solicitacao_enviada_em ?? ""} onChange={(e) => mudar({ solicitacao_enviada_em: e.target.value || null })} />
                <Button type="button" variant="outline" className="shrink-0" onClick={() => setVerSolicitacao(true)}>
                  <ClipboardCopy className="h-4 w-4 mr-1.5" /> Texto
                </Button>
              </div>
            </Campo>
            <Campo rotulo="Resposta da CDC">
              <Textarea rows={2} placeholder="Autorização, número de protocolo, observações"
                value={form.resposta_cdc ?? ""} onChange={(e) => mudar({ resposta_cdc: e.target.value || null })} />
            </Campo>
          </div>
          <LinhaSwitch
            rotulo="A CDC acompanhou a operação"
            dica="O plano convida a CODGEP e a equipe ambiental para a primeira docagem."
            valor={form.cdc_acompanhou} onChange={(v) => mudar({ cdc_acompanhou: v })}
          />
          {form.cdc_acompanhou && (
            <Campo rotulo="Quem acompanhou">
              <Input placeholder="Nome e setor" value={form.cdc_acompanhantes ?? ""} onChange={(e) => mudar({ cdc_acompanhantes: e.target.value || null })} />
            </Campo>
          )}
        </Secao>

        {/* 2 ─ Montagem e içamento */}
        <Secao valor="montagem" numero={2} titulo="Montagem e içamento" progresso={progresso.montagem}>
          <Campo rotulo="Início da operação" dica="Quando a lancha foi assentada na bacia.">
            <CampoDataHora valor={form.inicio_operacao} onChange={(v) => mudar({ inicio_operacao: v })} />
          </Campo>
          <ListaChecklist itens={CHECKLIST_MONTAGEM} marcados={form.checklist} onMarcar={marcar} />
          <AnexosDaEtapa docagemId={form.id} etapa="montagem" titulo="Fotos da montagem e do içamento" dica={fotoEtapa("montagem").dica}
            anexos={anexosDe("montagem")} criadoPor={criadoPor} tipo="foto" />
        </Secao>

        {/* 3 ─ Limpeza e pintura */}
        <Secao valor="limpeza" numero={3} titulo="Limpeza e pintura" progresso={progresso.limpeza}>
          <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
            <Campo rotulo="Tinta aplicada">
              <Input value={form.tinta ?? ""} onChange={(e) => mudar({ tinta: e.target.value || null })} />
            </Campo>
            <Campo rotulo="Quantidade">
              <CampoNumero valor={form.tinta_litros} onChange={(n) => mudar({ tinta_litros: n })} placeholder="opcional" sufixo="L" />
            </Campo>
          </div>
          <ListaChecklist itens={CHECKLIST_LIMPEZA} marcados={form.checklist} onMarcar={marcar} />
          <AnexosDaEtapa docagemId={form.id} etapa="limpeza" titulo="Fotos da limpeza e da pintura" dica={fotoEtapa("limpeza").dica}
            anexos={anexosDe("limpeza")} criadoPor={criadoPor} tipo="foto" />
        </Secao>

        {/* 4 ─ Ocorrências */}
        <Secao
          valor="ocorrencias" numero={4} titulo="Controle e ocorrências"
          extra={
            <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", comOcorrencia ? "bg-status-warn-bg text-status-warn" : "hidden bg-slate-100 text-slate-600 sm:inline")}>
              {comOcorrencia ? "com ocorrência" : "sem ocorrência"}
            </span>
          }
        >
          <LinhaSwitch
            rotulo="A lavagem foi suspensa"
            dica="Nível perto do limite da bacia, chuva intensa ou outro motivo."
            valor={form.houve_suspensao}
            onChange={(v) => mudar({ houve_suspensao: v, ...(v ? {} : { suspensao_motivo: null, suspensao_obs: null }) })}
          />
          {form.houve_suspensao && (
            <div className="grid gap-4 sm:grid-cols-[16rem_1fr]">
              <Campo rotulo="Motivo">
                <Select value={form.suspensao_motivo ?? ""} onValueChange={(v) => mudar({ suspensao_motivo: v as Docagem["suspensao_motivo"] })}>
                  <SelectTrigger><SelectValue placeholder="Selecionar…" /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(MOTIVOS_SUSPENSAO).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Campo>
              <Campo rotulo="O que aconteceu">
                <Input value={form.suspensao_obs ?? ""} onChange={(e) => mudar({ suspensao_obs: e.target.value || null })} />
              </Campo>
            </div>
          )}
          <LinhaSwitch
            rotulo="Houve vazamento"
            valor={form.houve_vazamento}
            onChange={(v) => mudar({
              houve_vazamento: v,
              ...(v ? {} : { kit_mitigacao_usado: false, saiu_para_area_externa: false, comunicado_cdc_em: null, vazamento_obs: null }),
            })}
          />
          {form.houve_vazamento && (
            <div className="space-y-3 rounded-md border border-status-warn/40 bg-status-warn-bg p-3">
              <LinhaSwitch rotulo="Kit de mitigação ambiental usado" valor={form.kit_mitigacao_usado} onChange={(v) => mudar({ kit_mitigacao_usado: v })} />
              <LinhaSwitch
                rotulo="Material saiu para fora da bacia"
                dica="Pelo plano, isso é comunicado à CDC."
                valor={form.saiu_para_area_externa}
                onChange={(v) => mudar({ saiu_para_area_externa: v, ...(v ? {} : { comunicado_cdc_em: null }) })}
              />
              {form.saiu_para_area_externa && (
                <Campo rotulo="Comunicado à CDC em">
                  <CampoDataHora valor={form.comunicado_cdc_em} onChange={(v) => mudar({ comunicado_cdc_em: v })} />
                </Campo>
              )}
              <Campo rotulo="O que aconteceu e o que foi feito">
                <Textarea rows={3} value={form.vazamento_obs ?? ""} onChange={(e) => mudar({ vazamento_obs: e.target.value || null })} />
              </Campo>
            </div>
          )}
          <Campo rotulo="Observações gerais">
            <Textarea rows={2} value={form.observacoes ?? ""} onChange={(e) => mudar({ observacoes: e.target.value || null })} />
          </Campo>
          <AnexosDaEtapa docagemId={form.id} etapa="ocorrencia" titulo="Fotos de ocorrências" dica={fotoEtapa("ocorrencia").dica}
            anexos={anexosDe("ocorrencia")} criadoPor={criadoPor} tipo="foto" />
        </Secao>

        {/* 5 ─ Coleta */}
        <Secao valor="coleta" numero={5} titulo="Coleta e destinação (Eco+)" progresso={progresso.coleta}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Campo rotulo="Horário da coleta" className="sm:col-span-1">
              <CampoDataHora valor={form.coleta_em} onChange={(v) => mudar({ coleta_em: v })} />
            </Campo>
            <Campo
              rotulo="Volume retirado"
              dica={
                form.volume_litros != null && form.volume_litros > VOLUME_ESTIMADO_L
                  ? `Acima da estimativa do plano (${fmtNumero(VOLUME_ESTIMADO_L)} L). A bacia comporta cerca de ${fmtNumero(CAPACIDADE_BACIA_L)} L.`
                  : `Aferido pela sucção da Eco+. O plano estimou até ${fmtNumero(VOLUME_ESTIMADO_L)} L.`
              }
            >
              <CampoNumero valor={form.volume_litros} onChange={(n) => mudar({ volume_litros: n })} placeholder="ex.: 3.200" sufixo="L" />
            </Campo>
            <Campo rotulo="Número do MTR" dica="Manifesto de Transporte de Resíduos emitido pela Eco+.">
              <Input value={form.mtr_numero ?? ""} onChange={(e) => mudar({ mtr_numero: e.target.value || null })} />
            </Campo>
          </div>
          <ListaChecklist itens={CHECKLIST_COLETA} marcados={form.checklist} onMarcar={marcar} />
          <div className="grid gap-3 lg:grid-cols-2">
            {ETAPAS_DOCUMENTO.filter((d) => d.etapa !== "documento").map((d) => (
              <AnexosDaEtapa key={d.etapa} docagemId={form.id} etapa={d.etapa} titulo={d.rotulo}
                dica={d.etapa === "certificado" ? "Costuma chegar dias depois da coleta." : "Foto ou PDF."}
                anexos={anexosDe(d.etapa)} criadoPor={criadoPor} tipo="documento" />
            ))}
          </div>
          <AnexosDaEtapa docagemId={form.id} etapa="coleta" titulo="Fotos da coleta" dica={fotoEtapa("coleta").dica}
            anexos={anexosDe("coleta")} criadoPor={criadoPor} tipo="foto" />
        </Secao>

        {/* 6 ─ Encerramento */}
        <Secao valor="encerramento" numero={6} titulo="Encerramento e envio à CDC" progresso={progresso.encerramento}>
          <Campo rotulo="Fim da operação" dica="Lancha retirada e lona recolhida.">
            <CampoDataHora valor={form.fim_operacao} onChange={(v) => mudar({ fim_operacao: v })} />
          </Campo>
          <ListaChecklist itens={CHECKLIST_ENCERRAMENTO} marcados={form.checklist} onMarcar={marcar} />
          <div className="grid gap-4 sm:grid-cols-[16rem_1fr]">
            <Campo rotulo="Estado da lona">
              <Select value={form.lona_estado ?? ""} onValueChange={(v) => mudar({ lona_estado: v as Docagem["lona_estado"] })}>
                <SelectTrigger><SelectValue placeholder="Selecionar…" /></SelectTrigger>
                <SelectContent>
                  {Object.entries(ESTADOS_LONA).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                </SelectContent>
              </Select>
            </Campo>
            <Campo rotulo="Dano encontrado">
              <Input placeholder="Furo, rasgo, ilhós soltos…" value={form.lona_obs ?? ""} onChange={(e) => mudar({ lona_obs: e.target.value || null })} />
            </Campo>
          </div>
          <AnexosDaEtapa docagemId={form.id} etapa="encerramento" titulo="Fotos do encerramento" dica={fotoEtapa("encerramento").dica}
            anexos={anexosDe("encerramento")} criadoPor={criadoPor} tipo="foto" />
          <AnexosDaEtapa docagemId={form.id} etapa="documento" titulo="Outros documentos"
            anexos={anexosDe("documento")} criadoPor={criadoPor} tipo="documento" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Relato enviado à CDC em" dica="Com as fotos, o volume e a documentação da Eco+.">
              <Input type="date" value={form.relato_enviado_em ?? ""} onChange={(e) => mudar({ relato_enviado_em: e.target.value || null })} />
            </Campo>
            <Campo rotulo="Enviado para">
              <Input placeholder="CODGEP" value={form.relato_enviado_para ?? ""} onChange={(e) => mudar({ relato_enviado_para: e.target.value || null })} />
            </Campo>
          </div>
          <Button asChild>
            <Link to={`/docagens/${form.id}/relatorio`} target="_blank">
              <FileText className="h-4 w-4 mr-2" /> Abrir relatório para a CDC
            </Link>
          </Button>
        </Secao>
      </Accordion>

      {/* Cancelar e excluir */}
      <div className="mt-6 flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => mudar({ cancelada: !form.cancelada })}>
          {form.cancelada ? "Reativar docagem" : "Cancelar docagem"}
        </Button>
        <Button type="button" variant="ghost" size="sm" className="text-status-danger" onClick={() => setConfirmarExclusao(true)}>
          <Trash2 className="h-4 w-4 mr-1.5" /> Excluir registro
        </Button>
      </div>

      {/* Barra de gravação */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-white/95 px-4 py-2.5 backdrop-blur md:left-60">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <span className={cn("flex items-center gap-1.5 text-sm",
            gravacao === "erro" ? "text-status-danger" : gravacao === "salvo" ? "text-status-ok" : "text-muted-foreground")}>
            {gravacao === "salvando" && <Loader2 className="h-4 w-4 animate-spin" />}
            {gravacao === "salvo" && <Check className="h-4 w-4" />}
            {gravacao === "salvo" && (salvoEm ? `Salvo às ${salvoEm.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "Tudo salvo")}
            {gravacao === "pendente" && "Alterações ainda não salvas"}
            {gravacao === "salvando" && "Salvando…"}
            {gravacao === "erro" && "Não salvou — tente de novo"}
          </span>
          <Button type="button" size="sm" disabled={gravacao === "salvo" || gravacao === "salvando"} onClick={() => void gravar()}>
            Salvar agora
          </Button>
        </div>
      </div>

      {/* Texto da solicitação */}
      <Dialog open={verSolicitacao} onOpenChange={setVerSolicitacao}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Solicitação à CDC</DialogTitle>
          </DialogHeader>
          <Textarea readOnly rows={16} className="text-sm" value={textoSolicitacao(form, lanchaNome)} />
          <div className="flex justify-end">
            <Button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(textoSolicitacao(form, lanchaNome));
                  toast.success("Texto copiado");
                } catch {
                  toast.error("Não consegui copiar; selecione o texto e copie à mão.");
                }
              }}
            >
              <ClipboardCopy className="h-4 w-4 mr-1.5" /> Copiar texto
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Exclusão */}
      <AlertDialog open={confirmarExclusao} onOpenChange={setConfirmarExclusao}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir o registro desta docagem?</AlertDialogTitle>
            <AlertDialogDescription>
              Apaga os dados e {anexos.length === 1 ? "o arquivo anexado" : `os ${anexos.length} arquivos anexados`}. Não dá para desfazer.
              Se a docagem só não aconteceu, use "Cancelar docagem".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() =>
                excluir.mutate(form.id, {
                  onSuccess: () => { toast.success("Registro excluído"); navigate("/docagens"); },
                  onError: (e) => toast.error(`Não excluiu: ${e instanceof Error ? e.message : String(e)}`),
                })
              }
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
