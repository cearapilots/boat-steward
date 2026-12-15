import { ReactNode, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAnexosDocagem, useDocagem } from "@/hooks/useDocagens";
import {
  CHECKLIST_COLETA, CHECKLIST_ENCERRAMENTO, CHECKLIST_LIMPEZA, CHECKLIST_MONTAGEM, ESTADOS_LONA,
  ETAPAS_FOTO, MOTIVOS_SUSPENSAO, fmtData, fmtDataHora, fmtHora, fmtNumero, pendencias, rotuloEtapa,
  type Docagem, type ItemChecklist,
} from "@/lib/docagem";

// O "relato sucinto da operação" que o plano promete à CODGEP: uma página A4
// por docagem, com as fotos, pronta para "Imprimir → Salvar como PDF".

function Titulo({ children }: { children: ReactNode }) {
  return <h2 className="mt-6 mb-2 border-b border-slate-300 pb-1 text-base font-bold text-slate-900 break-after-avoid">{children}</h2>;
}

function Linhas({ linhas }: { linhas: [string, ReactNode][] }) {
  return (
    <table className="w-full border-collapse text-sm">
      <tbody>
        {linhas.map(([rotulo, valor]) => (
          <tr key={rotulo} className="border-b border-slate-200 align-top">
            <td className="w-56 py-1.5 pr-3 font-medium text-slate-600">{rotulo}</td>
            <td className="py-1.5 text-slate-900">{valor}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Conferencia({ itens, d }: { itens: ItemChecklist[]; d: Docagem }) {
  return (
    <ul className="space-y-1 text-sm">
      {itens.map((i) => {
        const ok = d.checklist?.[i.chave] === true;
        return (
          <li key={i.chave} className="flex gap-2">
            <span className={ok ? "font-bold text-green-700" : "font-bold text-amber-700"}>{ok ? "✓" : "✗"}</span>
            <span className={ok ? "text-slate-900" : "font-medium text-amber-800"}>{i.rotulo}{!ok && " — não feito"}</span>
          </li>
        );
      })}
    </ul>
  );
}

export default function DocagemRelatorioPage() {
  const { id } = useParams();
  const { data: d, isLoading } = useDocagem(id);
  const { data: anexos = [] } = useAnexosDocagem(id);
  const [carregadas, setCarregadas] = useState(0);

  if (isLoading) return <p className="p-8 text-muted-foreground">Carregando relatório…</p>;
  if (!d) return <p className="p-8 text-status-danger">Docagem não encontrada.</p>;

  const lancha = d.lancha?.nome ?? "—";
  const fotos = anexos.filter((a) => ETAPAS_FOTO.some((e) => e.etapa === a.etapa) && a.url);
  const documentos = anexos.filter((a) => !ETAPAS_FOTO.some((e) => e.etapa === a.etapa));
  const faltam = pendencias(d, anexos);
  const prontas = carregadas >= fotos.length;
  const dataOperacao = d.inicio_operacao ? fmtData(d.inicio_operacao.slice(0, 10)) : fmtData(d.data_prevista);

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <style>{"@page { size: A4; margin: 14mm; }"}</style>

      <div className="sticky top-0 z-10 border-b bg-white/95 px-4 py-2.5 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-[210mm] items-center justify-between gap-3">
          <Link to={`/docagens/${d.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Voltar à docagem
          </Link>
          <Button size="sm" disabled={!prontas} onClick={() => window.print()}>
            <Printer className="h-4 w-4 mr-2" />
            {prontas ? "Imprimir ou salvar PDF" : `Carregando fotos (${carregadas}/${fotos.length})`}
          </Button>
        </div>
      </div>

      {faltam.length > 0 && (
        <div className="mx-auto mt-4 max-w-[210mm] rounded-md border border-amber-300 bg-amber-50 p-3 text-sm print:hidden">
          <p className="flex items-center gap-1.5 font-medium text-amber-800">
            <AlertTriangle className="h-4 w-4" /> Antes de enviar, ainda falta:
          </p>
          <p className="mt-1 text-amber-900">{faltam.join(" · ")}.</p>
        </div>
      )}

      <article className="mx-auto my-4 max-w-[210mm] bg-white px-10 py-8 shadow print:m-0 print:max-w-none print:p-0 print:shadow-none">
        <p className="text-[11px] font-semibold tracking-wider text-slate-500">PRATICAGEM DO CEARÁ</p>
        <p className="mt-3 text-sm italic text-slate-600">À Coordenadoria de Gestão Portuária da Companhia Docas do Ceará</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Relato da docagem com contenção de resíduos</h1>
        <p className="text-sm italic text-slate-600">Porto de Fortaleza | Mucuripe</p>

        <p className="mt-4 text-sm leading-relaxed text-slate-800">
          Relato da docagem da lancha <strong>{lancha}</strong> em <strong>{dataOperacao}</strong>, conforme o
          Plano de docagem com contenção de resíduos (Revisão 02, de 23/10/2026).
        </p>

        <Titulo>Identificação e horários</Titulo>
        <Linhas linhas={[
          ["Lancha", lancha],
          ["Data", dataOperacao],
          ["Horário previsto", d.hora_prevista_inicio ? `${fmtHora(d.hora_prevista_inicio)}${d.hora_prevista_fim ? ` às ${fmtHora(d.hora_prevista_fim)}` : ""}` : "—"],
          ["Início da operação", fmtDataHora(d.inicio_operacao)],
          ["Coleta pela Eco+", fmtDataHora(d.coleta_em)],
          ["Fim da operação", fmtDataHora(d.fim_operacao)],
          ["Solicitação prévia à CDC", d.solicitacao_enviada_em ? `enviada em ${fmtData(d.solicitacao_enviada_em)}` : "—"],
          ...(d.resposta_cdc ? [["Resposta da CDC", d.resposta_cdc] as [string, ReactNode]] : []),
          ["Acompanhamento da CDC", d.cdc_acompanhou ? (d.cdc_acompanhantes || "sim") : "não houve"],
        ]} />

        <Titulo>Montagem e teste com água limpa</Titulo>
        <Conferencia itens={CHECKLIST_MONTAGEM} d={d} />

        <Titulo>Limpeza e pintura</Titulo>
        <Linhas linhas={[
          ["Tinta aplicada", d.tinta || "—"],
          ["Quantidade", d.tinta_litros != null ? `${fmtNumero(d.tinta_litros, 1)} L` : "—"],
        ]} />
        <div className="mt-2"><Conferencia itens={CHECKLIST_LIMPEZA} d={d} /></div>

        <Titulo>Controle durante o serviço</Titulo>
        {!d.houve_suspensao && !d.houve_vazamento ? (
          <p className="text-sm text-slate-800">Sem suspensão da lavagem e sem vazamento.</p>
        ) : (
          <Linhas linhas={[
            ...(d.houve_suspensao ? [["Suspensão da lavagem", `${d.suspensao_motivo ? MOTIVOS_SUSPENSAO[d.suspensao_motivo] : "motivo não informado"}${d.suspensao_obs ? ` — ${d.suspensao_obs}` : ""}`] as [string, ReactNode]] : []),
            ...(d.houve_vazamento ? [
              ["Vazamento", d.vazamento_obs || "sim"] as [string, ReactNode],
              ["Kit de mitigação ambiental", d.kit_mitigacao_usado ? "usado" : "não usado"] as [string, ReactNode],
              ["Material fora da bacia", d.saiu_para_area_externa
                ? `sim — comunicado à CDC em ${fmtDataHora(d.comunicado_cdc_em)}`
                : "não"] as [string, ReactNode],
            ] : []),
          ]} />
        )}

        <Titulo>Coleta e destinação dos resíduos</Titulo>
        <Linhas linhas={[
          ["Empresa", "Eco+ Serviços Ambientais (caminhão com sucção a vácuo; tratamento físico-químico em ETE licenciada)"],
          ["Volume retirado", d.volume_litros != null ? `${fmtNumero(d.volume_litros, 1)} litros, aferidos pelo equipamento de sucção` : "—"],
          ["MTR", d.mtr_numero || "—"],
          ["Documentos anexados", documentos.length ? documentos.map((a) => `${rotuloEtapa(a.etapa)}: ${a.nome_arquivo ?? "arquivo"}`).join("; ") : "—"],
        ]} />
        <div className="mt-2"><Conferencia itens={CHECKLIST_COLETA} d={d} /></div>

        <Titulo>Encerramento</Titulo>
        <Conferencia itens={CHECKLIST_ENCERRAMENTO} d={d} />
        <div className="mt-2">
          <Linhas linhas={[
            ["Estado da lona", d.lona_estado ? `${ESTADOS_LONA[d.lona_estado]}${d.lona_obs ? ` — ${d.lona_obs}` : ""}` : "—"],
          ]} />
        </div>

        {d.observacoes && (
          <>
            <Titulo>Observações</Titulo>
            <p className="whitespace-pre-line text-sm text-slate-800">{d.observacoes}</p>
          </>
        )}

        <Titulo>Fotografias</Titulo>
        {fotos.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhuma foto registrada.</p>
        ) : (
          ETAPAS_FOTO.map((e) => {
            const daEtapa = fotos.filter((a) => a.etapa === e.etapa);
            if (daEtapa.length === 0) return null;
            return (
              <section key={e.etapa} className="mt-3">
                <p className="mb-1.5 text-sm font-semibold text-slate-700 break-after-avoid">{e.rotulo}</p>
                <div className="grid grid-cols-2 gap-3">
                  {daEtapa.map((a, i) => (
                    <figure key={a.id} className="break-inside-avoid">
                      <img
                        src={a.url!}
                        alt={a.legenda ?? e.rotulo}
                        className="h-56 w-full rounded border border-slate-200 object-cover"
                        onLoad={() => setCarregadas((n) => n + 1)}
                        onError={() => setCarregadas((n) => n + 1)}
                      />
                      <figcaption className="mt-1 text-xs text-slate-600">
                        {e.rotulo} {i + 1}{a.legenda ? ` — ${a.legenda}` : ""}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </section>
            );
          })
        )}

        <p className="mt-8 border-t border-slate-200 pt-2 text-[11px] text-slate-500">
          Praticagem do Ceará · relato gerado em {fmtDataHora(new Date().toISOString())}.
        </p>
      </article>
    </div>
  );
}
