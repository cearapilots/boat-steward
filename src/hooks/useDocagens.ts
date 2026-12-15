import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  BUCKET_DOCAGENS,
  comprimirFoto,
  idArquivo,
  type Docagem,
  type DocagemAnexo,
  type EtapaAnexo,
} from "@/lib/docagem";

// `docagens` e `docagem_anexos` ainda não estão em types.ts (que não sobe).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type DocagemResumo = Docagem & { anexos: { id: string; etapa: EtapaAnexo }[] };

export function useDocagens() {
  return useQuery({
    queryKey: ["docagens"],
    queryFn: async (): Promise<DocagemResumo[]> => {
      const { data, error } = await db
        .from("docagens")
        .select("*, lancha:lanchas(id,nome), anexos:docagem_anexos(id,etapa)")
        .order("data_prevista", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useDocagem(id: string | undefined) {
  return useQuery({
    queryKey: ["docagem", id],
    enabled: !!id,
    queryFn: async (): Promise<Docagem> => {
      const { data, error } = await db
        .from("docagens")
        .select("*, lancha:lanchas(id,nome)")
        .eq("id", id)
        .single();
      if (error) throw error;
      return data;
    },
  });
}

// Os arquivos ficam em bucket privado: cada leitura gera links que valem 1 h.
// Com 30 min de staleTime, a tela renova os links antes de eles vencerem.
export function useAnexosDocagem(docagemId: string | undefined) {
  return useQuery({
    queryKey: ["docagem_anexos", docagemId],
    enabled: !!docagemId,
    staleTime: 30 * 60 * 1000,
    queryFn: async (): Promise<DocagemAnexo[]> => {
      const { data, error } = await db
        .from("docagem_anexos")
        .select("*")
        .eq("docagem_id", docagemId)
        .order("created_at");
      if (error) throw error;
      const anexos = (data ?? []) as DocagemAnexo[];
      if (anexos.length === 0) return anexos;
      const { data: links, error: errLinks } = await supabase.storage
        .from(BUCKET_DOCAGENS)
        .createSignedUrls(anexos.map((a) => a.caminho), 3600);
      if (errLinks) throw errLinks;
      const porCaminho = new Map((links ?? []).map((l) => [l.path, l.signedUrl]));
      return anexos.map((a) => ({ ...a, url: porCaminho.get(a.caminho) ?? null }));
    },
  });
}

export function useCriarDocagem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (nova: {
      lancha_id: string;
      data_prevista: string;
      hora_prevista_inicio: string | null;
      hora_prevista_fim: string | null;
      checklist: Record<string, boolean>;
      relato_enviado_para: string | null;
      criado_por: string | null;
    }): Promise<string> => {
      const { data, error } = await db.from("docagens").insert(nova).select("id").single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["docagens"] }),
  });
}

export function useSalvarDocagem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, campos }: { id: string; campos: Partial<Docagem> }): Promise<Docagem> => {
      const { data, error } = await db
        .from("docagens")
        .update(campos)
        .eq("id", id)
        .select("*, lancha:lanchas(id,nome)")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (d) => {
      qc.setQueryData(["docagem", d.id], d);
      qc.invalidateQueries({ queryKey: ["docagens"] });
    },
  });
}

export function useExcluirDocagem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data: anexos, error: errAnexos } = await db
        .from("docagem_anexos")
        .select("caminho")
        .eq("docagem_id", id);
      if (errAnexos) throw errAnexos;
      if (anexos?.length) {
        const { error: errArquivos } = await supabase.storage
          .from(BUCKET_DOCAGENS)
          .remove(anexos.map((a: { caminho: string }) => a.caminho));
        if (errArquivos) throw errArquivos;
      }
      const { error } = await db.from("docagens").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["docagens"] }),
  });
}

// Foto vai reduzida (ver comprimirFoto); PDF vai como veio. Se o registro em
// `docagem_anexos` falhar, o arquivo já enviado é apagado, para não sobrar
// objeto sem dono no bucket.
export function useEnviarAnexo(docagemId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ arquivo, etapa, criadoPor }: { arquivo: File; etapa: EtapaAnexo; criadoPor: string | null }) => {
      const ehPdf = arquivo.type === "application/pdf" || /\.pdf$/i.test(arquivo.name);
      const ehImagem = arquivo.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(arquivo.name);
      if (!ehPdf && !ehImagem) throw new Error(`"${arquivo.name}" não é foto nem PDF.`);
      const corpo: Blob = ehPdf ? arquivo : await comprimirFoto(arquivo);
      if (corpo.size > 15 * 1024 * 1024) throw new Error(`"${arquivo.name}" passa de 15 MB.`);
      const tipo = ehPdf ? "application/pdf" : "image/jpeg";
      const caminho = `${docagemId}/${etapa}/${idArquivo()}.${ehPdf ? "pdf" : "jpg"}`;

      const { error: errEnvio } = await supabase.storage
        .from(BUCKET_DOCAGENS)
        .upload(caminho, corpo, { contentType: tipo, upsert: false });
      if (errEnvio) throw errEnvio;

      const { error } = await db.from("docagem_anexos").insert({
        docagem_id: docagemId,
        etapa,
        caminho,
        nome_arquivo: arquivo.name,
        tipo_mime: tipo,
        tamanho_bytes: corpo.size,
        criado_por: criadoPor,
      });
      if (error) {
        await supabase.storage.from(BUCKET_DOCAGENS).remove([caminho]);
        throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["docagem_anexos", docagemId] });
      qc.invalidateQueries({ queryKey: ["docagens"] });
    },
  });
}

export function useAtualizarLegenda(docagemId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, legenda }: { id: string; legenda: string }) => {
      const { error } = await db
        .from("docagem_anexos")
        .update({ legenda: legenda.trim() || null })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["docagem_anexos", docagemId] }),
  });
}

export function useExcluirAnexo(docagemId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (anexo: DocagemAnexo) => {
      const { error: errArquivo } = await supabase.storage.from(BUCKET_DOCAGENS).remove([anexo.caminho]);
      if (errArquivo) throw errArquivo;
      const { error } = await db.from("docagem_anexos").delete().eq("id", anexo.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["docagem_anexos", docagemId] });
      qc.invalidateQueries({ queryKey: ["docagens"] });
    },
  });
}
