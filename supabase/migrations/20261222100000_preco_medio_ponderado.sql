-- ─────────────────────────────────────────────────────────────────────────────
-- 22/12/2026 — preco_medio_litro passa a ser ponderado (custo ÷ litros)
--
-- Era a média SIMPLES de vl_unitario: um abastecimento de 3 L pesava igual a um
-- de 700 L. A compra de 3,0 L a R$ 45,00 da "Prade Cicero", que se repete (agosto
-- e novembro de 2026), levou a Flexeiras de R$ 6,36 para R$ 10,20 em novembro e
-- fez o detector 10 do briefing disparar falso; o agente recalculava o ponderado
-- à mão toda semana e pedia a correção como "FleetIQ Hub".
--
-- Agora é SUM(vl_total) / SUM(dc_litros), o preço que de fato se pagou por litro.
-- Muda o valor de todos os meses, inclusive os passados, de forma consistente —
-- a faixa de seis meses do detector 10 passa a ser calculada na mesma base.
-- Nenhuma tela do FleetIQ lê esta view; só o FleetIQ Analytics.
--
-- O resto da view é cópia exata da 20260904100000, a definição vigente.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE VIEW public.v_analytics_frota_mes AS
WITH calendario AS (
  SELECT l.id AS lancha_id, l.nome AS lancha, l.id_webpilot::integer AS cd_lancha, m.ano_mes
  FROM lanchas l
  CROSS JOIN (SELECT DISTINCT to_char(dh_manobra, 'YYYY-MM') AS ano_mes
              FROM manobras_lanchas WHERE dh_manobra IS NOT NULL) m
  WHERE l.id_webpilot IS NOT NULL
),
manobras AS (
  SELECT cd_lancha, to_char(dh_manobra, 'YYYY-MM') AS ano_mes,
         count(*) AS manobras,
         count(*) FILTER (WHERE ds_porto::text = 'Mucuripe') AS man_mucuripe,
         count(*) FILTER (WHERE ds_porto::text ILIKE 'pec%')  AS man_pecem
  FROM manobras_lanchas WHERE dh_manobra IS NOT NULL
  GROUP BY cd_lancha, to_char(dh_manobra, 'YYYY-MM')
),
-- Horas vêm do horímetro, não de SUM(dc_dif_be), que contava o mesmo intervalo
-- duas vezes quando dois eventos caíam no mesmo momento. Causa, método e
-- validação estão no cabeçalho desta migration.
horas_op AS (
  SELECT cd_lancha, ano_mes, horas_operadas, n_leituras
  FROM public.v_analytics_horas_mes
),
combustivel AS (
  SELECT cd_lancha, ano_mes,
         sum(dc_litros) AS litros, sum(vl_total) AS custo_combustivel_wp,
         -- ponderado desde 22/12/2026; era avg(vl_unitario), ver o cabeçalho
         (sum(vl_total) / NULLIF(sum(dc_litros), 0))::numeric AS preco_medio_litro,
         count(*) AS n_abastecimentos
  FROM abastecimentos_combustivel WHERE cd_lancha IS NOT NULL
  GROUP BY cd_lancha, ano_mes
),
custos AS (
  SELECT
    CASE centro_resultado WHEN 'Flexeiras' THEN 121 WHEN 'Fortim' THEN 1003
                          WHEN 'Taíba' THEN 117 ELSE NULL::integer END AS cd_lancha,
    ano_mes,
    sum(valor) AS custo_total,
    sum(valor) FILTER (WHERE tipo_despesa ILIKE '%manuten%'
                          OR tipo_despesa ILIKE '%repar%')   AS custo_manutencao,
    sum(valor) FILTER (WHERE tipo_despesa ILIKE '%combust%') AS custo_combustivel_contabil
  FROM despesas
  WHERE centro_resultado = ANY (ARRAY['Flexeiras','Fortim','Taíba'])
  GROUP BY 1, ano_mes
),
ocorrencias AS (
  SELECT lancha_id, ano_mes,
    sum(horas_no_mes) FILTER (WHERE conta_manutencao)          AS h_manutencao,
    sum(horas_no_mes) FILTER (WHERE conta_downtime)            AS h_inoperante,
    -- CORREÇÃO 1: numerador próprio do índice de intervenção
    sum(horas_no_mes) FILTER (WHERE conta_indice_intervencao)  AS h_indice_intervencao,
    sum(horas_no_mes) FILTER (WHERE conta_downtime_tecnico)    AS h_corretiva_inop,
    sum(horas_no_mes) FILTER (WHERE classe = 'corretiva'  AND conta_manutencao) AS h_corretiva,
    sum(horas_no_mes) FILTER (WHERE classe = 'preventiva' AND conta_manutencao) AS h_preventiva,
    sum(horas_no_mes) FILTER (WHERE classe = 'projeto')     AS h_projeto_excluida,
    sum(horas_no_mes) FILTER (WHERE classe = 'treinamento') AS h_treinamento_excluida,
    count(DISTINCT cd_ocorrencia) FILTER (WHERE conta_downtime_tecnico) AS n_corretivas_inop,
    count(DISTINCT cd_ocorrencia) FILTER (WHERE classe IN ('corretiva','preventiva')) AS n_intervencoes
  FROM v_analytics_ocorrencias_mes
  GROUP BY lancha_id, ano_mes
)
SELECT
  c.lancha_id, c.lancha, c.cd_lancha, c.ano_mes,
  substring(c.ano_mes, 1, 4) || '-T'
    || (((substring(c.ano_mes, 6, 2)::integer - 1) / 3) + 1)::text AS trimestre,
  COALESCE(mn.manobras, 0)     AS manobras,
  COALESCE(mn.man_mucuripe, 0) AS man_mucuripe,
  COALESCE(mn.man_pecem, 0)    AS man_pecem,
  round(COALESCE(ho.horas_operadas, 0), 1) AS horas_operadas,
  COALESCE(ho.n_leituras, 0)               AS n_leituras_horimetro,
  round(COALESCE(oc.h_manutencao, 0), 1)           AS h_manutencao,
  round(COALESCE(oc.h_corretiva, 0), 1)            AS h_corretiva,
  round(COALESCE(oc.h_preventiva, 0), 1)           AS h_preventiva,
  round(COALESCE(oc.h_inoperante, 0), 1)           AS h_inoperante_sem_merge,
  round(COALESCE(oc.h_indice_intervencao, 0), 1)   AS h_indice_intervencao,
  round(COALESCE(oc.h_corretiva_inop, 0), 1)       AS h_corretiva_inop_sem_merge,
  round(COALESCE(oc.h_projeto_excluida, 0), 1)     AS h_projeto_excluida,
  round(COALESCE(oc.h_treinamento_excluida, 0), 1) AS h_treinamento_excluida,
  COALESCE(oc.n_corretivas_inop, 0) AS n_corretivas_inop,
  COALESCE(oc.n_intervencoes, 0)    AS n_intervencoes,
  round(COALESCE(cb.litros, 0), 0)             AS litros,
  round(COALESCE(cb.preco_medio_litro, 0), 3)  AS preco_medio_litro,
  COALESCE(cb.n_abastecimentos, 0)             AS n_abastecimentos,
  round(COALESCE(ct.custo_total, 0), 2)                 AS custo_total,
  round(COALESCE(ct.custo_manutencao, 0), 2)            AS custo_manutencao,
  round(COALESCE(ct.custo_combustivel_contabil, 0), 2)  AS custo_combustivel_contabil,
  round(COALESCE(cb.custo_combustivel_wp, 0), 2)        AS custo_combustivel_webpilot,
  CASE WHEN COALESCE(mn.manobras, 0) > 0
       THEN round(COALESCE(oc.n_corretivas_inop, 0)::numeric / mn.manobras::numeric * 100, 2)
  END AS corretivas_por_100_manobras,
  CASE WHEN COALESCE(mn.manobras, 0) > 0
       THEN round(COALESCE(oc.n_intervencoes, 0)::numeric / mn.manobras::numeric * 100, 2)
  END AS intervencoes_por_100_manobras,
  CASE WHEN COALESCE(mn.manobras, 0) > 0
       THEN round(COALESCE(oc.h_manutencao, 0) / mn.manobras::numeric, 2)
  END AS h_manutencao_por_manobra,
  -- CORREÇÃO 1: usa o numerador que exclui projeto/treinamento, conforme doc §5.3
  CASE WHEN COALESCE(ho.horas_operadas, 0) >= 20
       THEN round(COALESCE(oc.h_indice_intervencao, 0) / ho.horas_operadas * 100, 1)
  END AS indice_intervencao_pct,
  CASE WHEN COALESCE(mn.manobras, 0) > 0
       THEN round(COALESCE(cb.litros, 0) / mn.manobras::numeric, 1)
  END AS litros_por_manobra,
  CASE WHEN COALESCE(ho.horas_operadas, 0) >= 20
       THEN round(COALESCE(cb.litros, 0) / ho.horas_operadas, 1)
  END AS litros_por_hora_operada,
  CASE WHEN COALESCE(mn.manobras, 0) > 0
       THEN round(COALESCE(ct.custo_manutencao, 0) / mn.manobras::numeric * 100, 2)
  END AS custo_manutencao_por_100_manobras,
  (COALESCE(ho.horas_operadas, 0) < 20) AS exposicao_baixa,
  (COALESCE(ho.n_leituras, 0) < 3)      AS cobertura_horimetro_ruim,
  (c.ano_mes = to_char(CURRENT_DATE::timestamptz, 'YYYY-MM')) AS mes_em_curso
FROM calendario c
LEFT JOIN manobras    mn ON mn.cd_lancha = c.cd_lancha  AND mn.ano_mes = c.ano_mes
LEFT JOIN horas_op    ho ON ho.cd_lancha = c.cd_lancha  AND ho.ano_mes = c.ano_mes
LEFT JOIN combustivel cb ON cb.cd_lancha = c.cd_lancha  AND cb.ano_mes::text = c.ano_mes
LEFT JOIN custos      ct ON ct.cd_lancha = c.cd_lancha  AND ct.ano_mes::text = c.ano_mes
LEFT JOIN ocorrencias oc ON oc.lancha_id = c.lancha_id  AND oc.ano_mes = c.ano_mes;

-- ─── VERIFICAÇÃO ─────────────────────────────────────────────────────────────
-- SELECT lancha, ano_mes, preco_medio_litro, litros, custo_combustivel_webpilot
--   FROM public.v_analytics_frota_mes WHERE ano_mes IN ('2026-08','2026-11') ORDER BY 1, 2;
--    ESPERADO: Flexeiras em 2026-11 perto de 6,36 (era 10,195).
