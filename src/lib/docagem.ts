// Docagem no cais com bacia de contenção — o que o "Plano de docagem com
// contenção de resíduos" (Rev. 02, 23/10/2026) promete à Companhia Docas do
// Ceará, transformado em campos. A tabela é `docagens` (migration
// 20261215100000); as fotos e os documentos ficam no bucket privado `docagens`.
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";

export const BUCKET_DOCAGENS = "docagens";

// Do plano: estimativa inicial de resíduo por operação, a confirmar na 1ª
// docagem, e a capacidade geométrica da bacia até a borda.
export const VOLUME_ESTIMADO_L = 5000;
export const CAPACIDADE_BACIA_L = 34188;

export const TINTA_PADRAO = "Tritão Copperkote (International/AkzoNobel)";

export type Docagem = {
  id: string;
  lancha_id: string;
  data_prevista: string;
  hora_prevista_inicio: string | null;
  hora_prevista_fim: string | null;
  solicitacao_enviada_em: string | null;
  resposta_cdc: string | null;
  cdc_acompanhou: boolean;
  cdc_acompanhantes: string | null;
  inicio_operacao: string | null;
  coleta_em: string | null;
  fim_operacao: string | null;
  checklist: Record<string, boolean>;
  tinta: string | null;
  tinta_litros: number | null;
  houve_suspensao: boolean;
  suspensao_motivo: "nivel" | "chuva" | "outro" | null;
  suspensao_obs: string | null;
  houve_vazamento: boolean;
  kit_mitigacao_usado: boolean;
  saiu_para_area_externa: boolean;
  comunicado_cdc_em: string | null;
  vazamento_obs: string | null;
  observacoes: string | null;
  volume_litros: number | null;
  mtr_numero: string | null;
  lona_estado: "ok" | "reparar" | "substituir" | null;
  lona_obs: string | null;
  relato_enviado_em: string | null;
  relato_enviado_para: string | null;
  cancelada: boolean;
  criado_por: string | null;
  created_at: string;
  updated_at: string;
  lancha?: { id: string; nome: string } | null;
};

export type EtapaAnexo =
  | "montagem" | "limpeza" | "ocorrencia" | "coleta" | "encerramento"
  | "mtr" | "certificado" | "documento";

export type DocagemAnexo = {
  id: string;
  docagem_id: string;
  etapa: EtapaAnexo;
  caminho: string;
  nome_arquivo: string | null;
  tipo_mime: string | null;
  tamanho_bytes: number | null;
  legenda: string | null;
  criado_por: string | null;
  created_at: string;
  url?: string | null; // link assinado, preenchido na leitura
};

// ─── itens de conferência, na ordem do plano ─────────────────────────────────
export type ItemChecklist = { chave: string; rotulo: string; obrigatorio?: boolean };

// Etapa "Montagem e içamento" (era "Montagem e teste com água limpa" até
// 22/12/2026). O teste com água passou para o começo da limpeza, que é quando o
// plano o exige; a chave `teste_agua` não mudou.
export const CHECKLIST_MONTAGEM: ItemChecklist[] = [
  { chave: "piso", rotulo: "Piso examinado, sem pedras nem materiais cortantes" },
  { chave: "eva_lona", rotulo: "EVA inferior, lona e EVA superior nos pontos de apoio, lona sem dobras" },
  { chave: "bases_berco", rotulo: "Bases de madeira e berço posicionados sobre a lona" },
  { chave: "bordas", rotulo: "Bordas de 30 cm montadas em todo o perímetro" },
  { chave: "area_isolada", rotulo: "Área isolada, sem pessoas sob a carga durante o içamento" },
  { chave: "assentada", rotulo: "Lancha assentada no berço pelo guindaste, com as bases estáveis" },
  { chave: "epis", rotulo: "EPIs: capacete, macacão, botas, luvas, óculos e respirador" },
];

export const CHECKLIST_LIMPEZA: ItemChecklist[] = [
  { chave: "teste_agua", rotulo: "Teste com água limpa antes da limpeza: lona, cantos e apoios sem vazamento", obrigatorio: true },
  { chave: "jato_na_bacia", rotulo: "Raspagem e hidrojateamento direcionados para dentro da bacia" },
  { chave: "sobras_separadas", rotulo: "Sobras de tinta e solventes separadas da água de lavagem" },
  { chave: "produtos_tampados", rotulo: "Produtos tampados, em local ventilado e longe de fontes de ignição" },
];

export const CHECKLIST_COLETA: ItemChecklist[] = [
  { chave: "mangueiras", rotulo: "Mangueiras e conexões inspecionadas, tomada de sucção protegida" },
  { chave: "solidos_recolhidos", rotulo: "Sólidos remanescentes recolhidos para a Eco+" },
];

export const CHECKLIST_ENCERRAMENTO: ItemChecklist[] = [
  { chave: "lona_na_remocao", rotulo: "Lona mantida durante a remoção da lancha e do berço" },
  { chave: "limpeza_final", rotulo: "Limpeza final da área feita" },
  { chave: "lona_guardada", rotulo: "Lona inspecionada, seca e guardada" },
];

// Os itens são o procedimento de toda docagem, então a docagem nasce com todos
// marcados e o supervisor só desmarca o que não foi feito (pedido de 15/12/2026,
// para facilitar o preenchimento). Item desmarcado é a exceção, e aparece em
// destaque na tela e no relatório.
export const CHECKLIST_PADRAO: Record<string, boolean> = Object.fromEntries(
  [...CHECKLIST_MONTAGEM, ...CHECKLIST_LIMPEZA, ...CHECKLIST_COLETA, ...CHECKLIST_ENCERRAMENTO]
    .map((i) => [i.chave, true]),
);

export const MOTIVOS_SUSPENSAO: Record<NonNullable<Docagem["suspensao_motivo"]>, string> = {
  nivel: "Nível perto do limite da bacia",
  chuva: "Chuva intensa",
  outro: "Outro motivo",
};

export const ESTADOS_LONA: Record<NonNullable<Docagem["lona_estado"]>, string> = {
  ok: "Em bom estado",
  reparar: "Precisa de reparo",
  substituir: "Precisa ser substituída",
};

export const ETAPAS_FOTO: { etapa: EtapaAnexo; rotulo: string; dica: string }[] = [
  { etapa: "montagem", rotulo: "Montagem e içamento", dica: "Bacia montada, apoios com EVA, lancha no berço" },
  { etapa: "limpeza", rotulo: "Limpeza e pintura", dica: "Teste com água limpa, casco antes e depois da limpeza, pintura" },
  { etapa: "ocorrencia", rotulo: "Ocorrências", dica: "Vazamento, chuva forte, nível alto" },
  { etapa: "coleta", rotulo: "Coleta pela Eco+", dica: "Caminhão sugador, bacia esvaziada" },
  { etapa: "encerramento", rotulo: "Encerramento", dica: "Área limpa depois da remoção da lancha" },
];

export const ETAPAS_DOCUMENTO: { etapa: EtapaAnexo; rotulo: string }[] = [
  { etapa: "mtr", rotulo: "MTR — Manifesto de Transporte de Resíduos" },
  { etapa: "certificado", rotulo: "Certificado de destinação final" },
  { etapa: "documento", rotulo: "Outro documento" },
];

export function rotuloEtapa(etapa: EtapaAnexo): string {
  return ETAPAS_FOTO.find((e) => e.etapa === etapa)?.rotulo
    ?? ETAPAS_DOCUMENTO.find((e) => e.etapa === etapa)?.rotulo
    ?? etapa;
}

// ─── situação, calculada dos campos — nunca gravada ──────────────────────────
export type StatusDocagem = { chave: string; rotulo: string; classe: string };

export function statusDocagem(d: Docagem): StatusDocagem {
  if (d.cancelada) return { chave: "cancelada", rotulo: "Cancelada", classe: "bg-muted text-muted-foreground" };
  if (d.relato_enviado_em) return { chave: "concluida", rotulo: "Concluída", classe: "bg-status-ok-bg text-status-ok" };
  if (d.fim_operacao) return { chave: "falta_relato", rotulo: "Falta enviar à CDC", classe: "bg-status-warn-bg text-status-warn" };
  if (d.inicio_operacao) return { chave: "em_andamento", rotulo: "Em andamento", classe: "bg-blue-50 text-blue-700" };
  if (d.solicitacao_enviada_em) return { chave: "solicitada", rotulo: "Solicitada à CDC", classe: "bg-indigo-50 text-indigo-700" };
  return { chave: "prevista", rotulo: "Prevista", classe: "bg-slate-100 text-slate-700" };
}

// Só `false` é "não feito": a docagem nasce com tudo marcado, e item que não
// existia quando ela foi criada (ex.: os da montagem e içamento, 22/12/2026)
// também conta como feito. Ver CHECKLIST_PADRAO.
export function itemFeito(checklist: Record<string, boolean> | null | undefined, chave: string) {
  return checklist?.[chave] !== false;
}

function marcado(d: Docagem, chave: string) {
  return itemFeito(d.checklist, chave);
}

// O número ao lado do título conta só o que precisa ser preenchido (horários,
// fotos, volume, MTR…). A conferência fica fora da conta porque já vem marcada;
// o que conta nela é quantos itens foram desmarcados (`naoFeitos`).
export type ProgressoEtapa = { feitos: number; total: number; naoFeitos: number };

export function progressoEtapas(d: Docagem, anexos: DocagemAnexo[]) {
  const temAnexo = (...etapas: EtapaAnexo[]) => anexos.some((a) => etapas.includes(a.etapa));
  const conta = (itens: boolean[], conferencia: ItemChecklist[] = []): ProgressoEtapa => ({
    feitos: itens.filter(Boolean).length,
    total: itens.length,
    naoFeitos: conferencia.filter((i) => !marcado(d, i.chave)).length,
  });
  return {
    planejamento: conta([!!d.data_prevista, !!d.hora_prevista_inicio, !!d.solicitacao_enviada_em]),
    montagem: conta([!!d.inicio_operacao, temAnexo("montagem")], CHECKLIST_MONTAGEM),
    limpeza: conta([!!d.tinta, temAnexo("limpeza")], CHECKLIST_LIMPEZA),
    coleta: conta(
      [!!d.coleta_em, d.volume_litros != null, !!d.mtr_numero || temAnexo("mtr"), temAnexo("coleta")],
      CHECKLIST_COLETA,
    ),
    encerramento: conta([!!d.fim_operacao, !!d.lona_estado, !!d.relato_enviado_em], CHECKLIST_ENCERRAMENTO),
  };
}

// O que falta para o relato à CDC ficar completo. Não bloqueia nada: aparece
// no topo do relatório, para quem for enviar saber o que ainda conferir.
export function pendencias(d: Docagem, anexos: DocagemAnexo[]): string[] {
  const temAnexo = (etapa: EtapaAnexo) => anexos.some((a) => a.etapa === etapa);
  const p: string[] = [];
  if (!d.solicitacao_enviada_em) p.push("data em que a solicitação foi enviada à CDC");
  if (!d.inicio_operacao) p.push("início da operação");
  if (!temAnexo("montagem")) p.push("fotos da montagem");
  if (d.houve_suspensao && !d.suspensao_motivo) p.push("motivo da suspensão da lavagem");
  if (d.saiu_para_area_externa && !d.comunicado_cdc_em) p.push("quando a saída de material foi comunicada à CDC");
  if (!d.coleta_em) p.push("horário da coleta pela Eco+");
  if (d.volume_litros == null) p.push("volume retirado pela Eco+");
  if (!d.mtr_numero && !temAnexo("mtr")) p.push("MTR da Eco+");
  if (!temAnexo("coleta")) p.push("fotos da coleta");
  if (!d.fim_operacao) p.push("fim da operação");
  if (!d.lona_estado) p.push("estado da lona");
  return p;
}

// ─── textos prontos ──────────────────────────────────────────────────────────
export function textoSolicitacao(d: Docagem, lanchaNome: string): string {
  const data = format(parseISO(d.data_prevista), "dd/MM/yyyy (EEEE)", { locale: ptBR });
  const inicio = fmtHora(d.hora_prevista_inicio);
  const fim = fmtHora(d.hora_prevista_fim);
  const horario = inicio && fim ? `das ${inicio} às ${fim}` : inicio ? `a partir das ${inicio}` : "a confirmar";
  return [
    `Assunto: Docagem da lancha ${lanchaNome} — ${format(parseISO(d.data_prevista), "dd/MM/yyyy")}`,
    "",
    "À Coordenadoria de Gestão Portuária da Companhia Docas do Ceará,",
    "",
    "Conforme o Plano de docagem com contenção de resíduos (Revisão 02, de 23/10/2026), " +
      "informamos a próxima docagem no cais do Porto de Fortaleza (Mucuripe):",
    "",
    `Lancha: ${lanchaNome}`,
    `Data prevista: ${data}`,
    `Horário previsto: ${horario}`,
    "",
    "A operação seguirá o procedimento do plano, com bacia temporária de contenção " +
      "e coleta dos resíduos pela Eco+.",
    "",
    "Atenciosamente,",
    "Praticagem do Ceará",
  ].join("\n");
}

// ─── datas e números ─────────────────────────────────────────────────────────
// Data sem hora ("AAAA-MM-DD") não passa por Date, para não virar o dia anterior.
export function fmtData(data: string | null | undefined): string {
  if (!data) return "—";
  const [a, m, d] = data.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

export function fmtHora(hora: string | null | undefined): string {
  return hora ? hora.slice(0, 5) : "";
}

export function fmtDataHora(iso: string | null | undefined): string {
  return iso ? format(new Date(iso), "dd/MM/yyyy HH:mm") : "—";
}

// <input type="datetime-local"> trabalha na hora local, sem fuso.
export function isoParaInputLocal(iso: string | null | undefined): string {
  return iso ? format(new Date(iso), "yyyy-MM-dd'T'HH:mm") : "";
}

export function inputLocalParaIso(valor: string): string | null {
  return valor ? new Date(valor).toISOString() : null;
}

// "4.500" é quatro mil e quinhentos; "4.500,5" e "4500,5" têm decimal.
export function numeroBR(texto: string): number | null {
  const t = texto.trim().replace(/\s/g, "");
  if (!t) return null;
  const normal = t.includes(",")
    ? t.replace(/\./g, "").replace(",", ".")
    : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t;
  const n = Number(normal);
  return Number.isFinite(n) ? n : null;
}

export function fmtNumero(n: number | null | undefined, casas = 0): string {
  return n == null ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: casas });
}

// ─── fotos ───────────────────────────────────────────────────────────────────
// A foto do celular tem 3 a 8 MB. Reduzida para 1.600 px no lado maior e JPEG
// 82 %, fica com 300 a 600 KB e continua legível no relatório impresso.
export async function comprimirFoto(arquivo: File, ladoMax = 1600, qualidade = 0.82): Promise<Blob> {
  // createImageBitmap é o caminho rápido; o <img> é o reserva de navegador mais
  // antigo, e os dois respeitam a orientação gravada pela câmera do celular.
  let imagem: ImageBitmap | HTMLImageElement | null = null;
  let endereco: string | null = null;
  try {
    imagem = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
  } catch {
    try {
      endereco = URL.createObjectURL(arquivo);
      const img = new Image();
      img.src = endereco;
      await img.decode();
      imagem = img;
    } catch {
      if (endereco) URL.revokeObjectURL(endereco);
      throw new Error(`Não consegui abrir "${arquivo.name}". Envie em JPG ou PNG, ou tire a foto pela câmera.`);
    }
  }
  const larguraOriginal = imagem instanceof HTMLImageElement ? imagem.naturalWidth : imagem.width;
  const alturaOriginal = imagem instanceof HTMLImageElement ? imagem.naturalHeight : imagem.height;
  const escala = Math.min(1, ladoMax / Math.max(larguraOriginal, alturaOriginal));
  const largura = Math.round(larguraOriginal * escala);
  const altura = Math.round(alturaOriginal * escala);
  const canvas = document.createElement("canvas");
  canvas.width = largura;
  canvas.height = altura;
  canvas.getContext("2d")!.drawImage(imagem, 0, 0, largura, altura);
  if (imagem instanceof ImageBitmap) imagem.close();
  if (endereco) URL.revokeObjectURL(endereco);
  return new Promise((ok, falha) =>
    canvas.toBlob((b) => (b ? ok(b) : falha(new Error("Falha ao preparar a foto."))), "image/jpeg", qualidade),
  );
}

// Nome único do arquivo no bucket. randomUUID só existe em navegador recente.
export function idArquivo(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
