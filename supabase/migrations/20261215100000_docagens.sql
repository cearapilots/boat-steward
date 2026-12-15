-- ─────────────────────────────────────────────────────────────────────────────
-- 15/12/2026 — registro das docagens com contenção de resíduos
--
-- O "Plano de docagem com contenção de resíduos" (Revisão 02, 23/10/2026),
-- enviado à Coordenadoria de Gestão Portuária da Companhia Docas do Ceará,
-- assume dois compromissos por docagem:
--
--   · ANTES: "a cada nova docagem será encaminhada solicitação com a
--     identificação da lancha, a data e o horário previstos";
--   · DEPOIS: "serão registrados lancha, data, horários, fotografias, volume
--     retirado e eventuais ocorrências", com a documentação de coleta e
--     destinação da Eco+ arquivada e encaminhada à CODGEP com o relato.
--
-- Esta migration guarda isso no FleetIQ, para o supervisor de manutenção
-- preencher na aba Docagens, etapa por etapa, do celular, no cais.
--
-- O que NÃO muda: a periódica de Docagem continua vindo da ocorrência do
-- WebPilot pelo sync-ocorrencias. Esta tabela é o registro ambiental da
-- operação; não escreve em manutencoes_periodicas.
--
-- Fotos e documentos (MTR, certificado de destinação) ficam no bucket
-- PRIVADO `docagens`: a tela abre por link assinado, que vence em uma hora.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE public.docagens (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lancha_id               uuid NOT NULL REFERENCES public.lanchas(id),

  -- planejamento e solicitação à CDC
  data_prevista           date NOT NULL,
  hora_prevista_inicio    time,
  hora_prevista_fim       time,
  solicitacao_enviada_em  date,
  resposta_cdc            text,
  cdc_acompanhou          boolean NOT NULL DEFAULT false,
  cdc_acompanhantes       text,

  -- horários da operação
  inicio_operacao         timestamptz,   -- lancha assentada na bacia
  coleta_em               timestamptz,   -- sucção pela Eco+
  fim_operacao            timestamptz,   -- lancha retirada e lona recolhida

  -- itens de conferência do plano, {chave: true}; a lista e os rótulos ficam
  -- na tela (src/lib/docagem.ts), para um item novo não exigir migration
  checklist               jsonb NOT NULL DEFAULT '{}'::jsonb,

  -- limpeza e pintura
  tinta                   text DEFAULT 'Tritão Copperkote (International/AkzoNobel)',
  tinta_litros            numeric(6,1) CHECK (tinta_litros >= 0),

  -- controle durante o serviço
  houve_suspensao         boolean NOT NULL DEFAULT false,
  suspensao_motivo        text CHECK (suspensao_motivo IN ('nivel', 'chuva', 'outro')),
  suspensao_obs           text,
  houve_vazamento         boolean NOT NULL DEFAULT false,
  kit_mitigacao_usado     boolean NOT NULL DEFAULT false,
  saiu_para_area_externa  boolean NOT NULL DEFAULT false,
  comunicado_cdc_em       timestamptz,
  vazamento_obs           text,
  observacoes             text,

  -- coleta e destinação (Eco+)
  volume_litros           numeric(8,1) CHECK (volume_litros >= 0),
  mtr_numero              text,

  -- encerramento e envio à CDC
  lona_estado             text CHECK (lona_estado IN ('ok', 'reparar', 'substituir')),
  lona_obs                text,
  relato_enviado_em       date,
  relato_enviado_para     text,

  cancelada               boolean NOT NULL DEFAULT false,
  criado_por              text,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX docagens_lancha_data_idx ON public.docagens (lancha_id, data_prevista DESC);

CREATE TRIGGER trg_docagens_updated_at
  BEFORE UPDATE ON public.docagens
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

COMMENT ON TABLE public.docagens IS
  'Uma linha por docagem no cais com bacia de contenção, conforme o Plano de '
  'docagem com contenção de resíduos (Rev. 02, 23/10/2026) enviado à CDC. Não '
  'alimenta a periódica de Docagem, que vem do WebPilot.';
COMMENT ON COLUMN public.docagens.volume_litros IS
  'Volume de resíduo retirado pela Eco+, aferido pelo equipamento de sucção. '
  'O plano estimou até 5.000 L por operação, a confirmar na primeira docagem.';
COMMENT ON COLUMN public.docagens.checklist IS
  'Itens de conferência marcados, {chave: true}. Lista e rótulos em src/lib/docagem.ts.';

CREATE TABLE public.docagem_anexos (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  docagem_id     uuid NOT NULL REFERENCES public.docagens(id) ON DELETE CASCADE,
  etapa          text NOT NULL CHECK (etapa IN (
                   'montagem', 'limpeza', 'ocorrencia', 'coleta', 'encerramento',
                   'mtr', 'certificado', 'documento')),
  caminho        text NOT NULL UNIQUE,     -- objeto no bucket `docagens`
  nome_arquivo   text,
  tipo_mime      text,
  tamanho_bytes  integer,
  legenda        text,
  criado_por     text,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX docagem_anexos_docagem_idx ON public.docagem_anexos (docagem_id, etapa, created_at);

COMMENT ON TABLE public.docagem_anexos IS
  'Fotos por etapa e documentos (MTR, certificado de destinação) de cada docagem. '
  'O arquivo fica no bucket privado docagens, no caminho indicado.';

-- Mesmo acesso das outras tabelas do FleetIQ: quem entra no sistema vê e edita.
-- Sem leitura anônima: é registro interno.
ALTER TABLE public.docagens       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docagem_anexos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "usuarios autenticados podem tudo" ON public.docagens
  FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "usuarios autenticados podem tudo" ON public.docagem_anexos
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ─── bucket das fotos e documentos ───────────────────────────────────────────
-- Privado, até 15 MB por arquivo. A tela reduz cada foto para ~1.600 px antes
-- de enviar, então o normal é 300 a 600 KB; o limite é para PDF de MTR.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('docagens', 'docagens', false, 15728640,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "docagens: autenticados leem" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'docagens');
CREATE POLICY "docagens: autenticados enviam" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'docagens');
CREATE POLICY "docagens: autenticados apagam" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'docagens');
