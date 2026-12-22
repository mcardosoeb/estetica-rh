# Rafaela Holsbach Estética: agenda da esteticista

App de agenda para uma esteticista que trabalha sozinha. Funciona junto com o Google Agenda dela
(não substitui). Interface toda em português do Brasil. Leia também AGENTS.md (Next.js 16 tem mudanças).

## Comandos
- `npm run dev`: desenvolvimento (http://localhost:3000, abre a demonstração)
- `npm test`: testes das regras (Vitest)
- `npm run typecheck` e `npm run lint`
- `npm run build` e `npm start`: produção
- `npm run test:e2e`: testes de interface (Playwright, 4 tamanhos); rode `npm run build` antes. Chromium fora do padrão: `CHROMIUM_PATH=...`.
  Sobe junto um Google de mentira (`e2e/google-falso.mjs`, porta 3299) para o teste de ponta a ponta do Google.
- `npm run capturas`: capturas de tela nos 4 tamanhos, com o app rodando (`BASE=http://localhost:3000`), em `capturas/`

## Decisões
- Visual (dono, 20/12): estilo claro de painel. Fundo cinza claro, cartões brancos, fonte Inter (`src/app/fonts`), petróleo da marca como destaque
  (`--acento`), horários livres em dourado claro (`--vago*`), linha do agora vermelha (`--led`), quem está em atendimento em âmbar (`--atual`).
  Tokens em `globals.css`. Na tela larga, topo na largura toda e menu do lado com ícones e seções (Cadastros, Ajustes); no celular, abas com ícone embaixo.
- Next.js 16 (App Router, sem Cache Components) + TypeScript, better-sqlite3, CSS próprio com tokens (sem Tailwind).
- Bancos separados por mundo: `demo.db` (fictício), `real.db` e `sistema.db` (sessões e conexões Google). Nunca misturar.
- Dinheiro em centavos. Horas no banco em UTC (ISO); regras usam data local + minutos desde a meia-noite em America/Sao_Paulo (`src/lib/tempo.ts`).
- Regras puras em `src/lib` (testadas); acesso a banco em `src/servidor`; rotas finas em `src/app/api`.
- Interface: `src/telas` (Hoje, Agenda, Clientes, Ajustes, Resultados), `src/folhas` (painéis: Marcar, Finalizar, detalhe), `src/componentes`.
  Leituras via `useDados` (`src/cliente/api.ts`): memória compartilhada + cópia no aparelho para ficar sem internet;
  o servidor manda `X-Mundo` e o cache de demo e real fica separado. Mudanças via `useApp().mudar` (exige conexão).
- Agenda (`src/telas/Agenda.tsx`): Dia (linha do tempo), Semana em grade como no Google Agenda (`src/componentes/GradeSemana.tsx`,
  regras em `src/lib/grade.ts`) e Mês (`GradeMes.tsx`, `/api/mes`). Ela usa muito o Google Agenda (faz Medicina): manter o jeito dele.
  Passar o dedo para o lado (ou as setas do teclado) troca dia/semana/mês (`src/cliente/gestos.ts`); em Hoje, mostra os dias vizinhos.
  Livres em destaque (fundo ciano e "Marcar"); compromissos do Google listrados com o título.
- Densidade (pedido do dono, 20/12): barras fixas baixas no celular, linha do tempo com meio dia ou mais na tela (`pxPorMinuto`,
  horários de no mínimo 30 px numa linha só), e no computador (mouse) tudo mais compacto e ícones menores. Na tela larga o menu e o
  painel de Hoje se escondem com transição numa seta flutuante na borda da coluna (`.alternar-coluna`), que continua à vista com a
  coluna fechada e gira para o lado em que ela vai (preferência no aparelho). No celular, a gaveta do painel entra e sai deslizando.
  Botões de coluna com seta dupla (`avancar-duplo`/`voltar-duplo`). Setas de dia ficam à direita da data e só a partir de 600 px; no celular troca de dia passando o dedo.
- Segunda rodada (dono, 20/12): Hoje só com a data no topo (logo completa com o nome, pedido de 20/12 no artefato), sem valores nos cards; tocar num agendamento abre o
  card em janela CENTRALIZADA (todas as folhas são janelas no centro) com horário em destaque, valor, telefone (WhatsApp) e
  observações. Painel do dia: "X de Y finalizados", Pendentes (sem valores) e calendário do mês com o número de atendimentos
  por dia (`CalendarioMes.tsx`, `/api/contagem`; tocar abre `/agenda?dia=`). No celular e tablet o painel abre pelos três
  pontinhos (gaveta). O painel sempre lista horários livres: os de hoje que ainda não passaram ou, se acabaram (fim do dia, folga),
  os do próximo dia de trabalho (`/api/horarios?a_partir=`). Ajustes com ícone de engrenagem. No menu, Link de agendamento, Google Agenda e Planilhas e cópia têm página própria
  (`/ajustes/link`, `/ajustes/google`, `/ajustes/dados`, `TelaAjusteUnico`); "Todos os ajustes" é `/ajustes`. Semana só com o nome da cliente. Horários vagos em dourado claro (`--vago*` em globals.css).
- No Marcar, tocar num procedimento só marca ou desmarca (soma vários, e o de sempre da cliente já vem marcado); segue só no botão de baixo (dono, 20/12).
- Marcar tem "Cliente nova" (nome e telefone sem sair do Marcar). Finalizar tem "Agendar o retorno" (e o card de um
  atendimento finalizado também): abre o Marcar com a mesma cliente na escolha do procedimento (pode ser outro), com o de agora como atalho (`rascunhoRetorno`).
- Telefone da cliente abre a conversa no WhatsApp (`linkWhatsApp` em `src/lib/texto.ts`, link wa.me com 55; sem número válido, liga).
- Duração sugerida (`src/lib/duracao.ts`): tempo salvo > mediana dos últimos 5 reais (3+) > tempo médio. Mais rápida: lembra sozinho (visível no Finalizar). Mais lenta: pergunta.
- Google Agenda (`src/servidor/google/`): OAuth próprio com PKCE (`oauth.ts`; login pede só `openid email`, conectar pede
  `calendar.calendarlist.readonly` + `calendar.events.owned`), cliente HTTP sem bibliotecas (`api.ts`), fila de gravações com
  versão (`fila.ts`) e sincronização (`sincronizar.ts`): empurra a fila e depois puxa pelo syncToken (410 = completa).
  Id do evento = id do atendimento (gravado antes de enviar; 409 = já existe, confere e restaura), propriedades privadas
  `encaixeId`/`encaixeMundo`, sem convidados, `sendUpdates=none`, If-Match com ETag (412 = edição simultânea: fica o horário
  do Google). O Google é referência: mudou ou apagou lá, o atendimento marcado segue e gera aviso (Hoje). Roda depois de cada
  mudança, ao abrir o app e a cada minuto com ele aberto (`sincronizarSePreciso` no GET /api/estado), uma rodada por vez.
  Trocar de agenda leva os próximos atendimentos (move, mesmo id). Com o Google ligado, a demonstração pede login.
  Testes: `tests/google.test.ts` contra `tests/google-falso.ts`. Guia das credenciais (modo Pessoal): `docs/google-agenda.md`.
- Resultados (`/resultados`, regras em `src/lib/resultados.ts`, consulta em `src/servidor/resultados.ts`): aba em todos os
  tamanhos (pedido do dono, 20/12; no celular estreito as abas ficam mais compactas para caber com o Marcar).
  Recebido pela data do pagamento; período em andamento comparado com o anterior cortado no mesmo ponto; sem despesas
  nem lucro (decisão do dono, 20/12: o app registra atendimentos e ganhos); horário livre = mesma regra dos horários livres da agenda, só o que já passou (vãos menores que o
  menor procedimento não contam); falta/cancelamento: minutos vazios contam como perdidos (não como livres), valor perdido
  só se metade do horário ficou vazio; estimativa = horas livres × média por hora (mínimo 5 atendimentos), arredondada.
  Gráficos em `src/componentes/Graficos.tsx`: título é a conclusão, dica no toque/teclado, "Ver em tabela" em todos.
- Dados (`src/servidor/dados.ts`, Ajustes): planilhas CSV
  para Excel (BOM, `;`, proteção contra fórmula), cópia de segurança (`db.backup`) e restaurar só nos dados reais
  (confere integridade, versão e mundo; guarda uma cópia do banco anterior ao lado; zera o syncToken do Google).
- Agendamento pela cliente (pedido do dono, 20/12, inspirado no link do Agendin): página pública `/agendar` (dados reais) e
  `/agendar/demo` (demonstração, só com DEMO_ABERTA), em `src/telas/AgendarPublico.tsx`, fora do layout do app (`src/app/(app)` tem o
  layout com login). API sem login em `/api/publico/[mundo]/` (pagina, horarios, agendar), regras em `src/servidor/publico.ts`:
  só procedimentos e horários livres (de 15 em 15, com antecedência mínima e até N dias, padrão 90; a cliente escolhe num calendário do mês, `CalendarioPublico`), nunca dados de clientes. Entra direto
  na agenda (e no Google), `origem='link'` e `visto=0`: aparece no sino de notificações do topo (`Notificacoes.tsx`, decisão do dono 20/12) até ela abrir o card ou marcar como visto. Cliente achada pelo WhatsApp (dígitos sem 55/0);
  proteções: campo escondido, limite por endereço e no máximo 3 futuros por telefone. No fim, "Enviar mensagem no WhatsApp" abre a conversa com a Rafaela com o texto do agendamento já escrito (`linkWhatsApp(tel, texto)`). Ajustes > Agendamento pela cliente
  (`AjustesLink.tsx`, `/api/link`): ligar (real começa fechado, demo aberto), antecedência, prazo, procedimentos ocultos, WhatsApp e endereço.
- Nome do app = nome da estética, "Rafaela Holsbach Estética" (decisão do dono, 19/12), em `src/lib/config.ts`: `APP.nome`,
  `APP.nomeCurto` (rótulo do ícone) e `APP.arquivo` (nomes de arquivos baixados). "encaixe" ficou só como prefixo interno
  (chaves no aparelho, cache do service worker, propriedades privadas no Google): não trocar.

- Evolução da cliente (pedido do dono, 22/12: as 15 ideias da pesquisa). Regras em `src/lib/evolucao.ts`, banco em
  `src/servidor/evolucao.ts` (migração 4: `fichas`, `fotos` com a imagem em BLOB, `registros`, `planos`, `avaliacoes`,
  `termos`, `convites_ficha`; procedimentos ganham `categoria` led/laser/facial/outro e `cuidados`). Ficha de saúde com
  alerta por tipo de procedimento (só "evitar"/"atenção", nunca bloqueia), fototipo, pele e pelo; "Mudou algo?" no card;
  ficha preenchida pela cliente por link de uso único (`/ficha/[token]`, 14 dias, oferecido no fim do `/agendar`).
  Fotos reduzidas no aparelho (1600 px + miniatura), câmera com sombra da foto anterior, comparar deslizando ou lado a lado.
  Sessão no mapa do corpo (`MapaCorpo.tsx`) com parâmetros, reação, dor e redução de pelos; notas da pele (7 critérios) com
  gráfico; plano com sessões e intervalo. Cuidados pós no WhatsApp (link, nunca automático) e pergunta "como ficou a pele"
  no sino 2 dias depois. Termos assinados no dedo (cópia do texto + assinatura PNG, revogável). Cliente com abas
  Agenda/Saúde/Evolução/Fotos/Termos (`src/telas/evolucao/`); folhas em `src/folhas/` (Ficha, Sessao, Camera, Comparar,
  Foto, Avaliacao, Plano, Termo). Finalizar não abre a sessão sozinho: caixa "Registrar a sessão" ou ação no aviso.
  Fotos ficam no banco, então a cópia de segurança já leva tudo.
- Cópia de antes da evolução (22/12): commit e7d83eb (última versão publicada antes dela) e arquivo git bundle na pasta
  do projeto (`agenda/copia-codigo/`). A evolução foi publicada em 22/12 (23c03f9, `app-v1`), autorizada pelo dono.
  Voltar o código não desfaz a migração 4: para voltar também os dados, restaurar a cópia de segurança que ele baixou antes.

- Tela fixa (dono, 20/12): sem zoom de pinça, toque duplo ou Ctrl (viewport `maximumScale: 1`, `touch-action: manipulation`,
  `TravaZoom.tsx` no layout raiz, vale também para `/agendar`).

## Regras
- Nunca alterar nem apagar eventos do Google que o app não criou sem ação clara dela. Nunca enviar convites ou e-mails às clientes.
- Reiniciar a demonstração só apaga `demo.db`. Nunca toca em dados reais nem no Google.
- Segredos só em variáveis de ambiente (`.env.example`). Tokens do Google criptografados (AES-256-GCM).
- Não registrar dados de clientes em logs (só ids, contagens e códigos: `src/servidor/log.ts`).
- Toda entrada da API passa por zod (`src/servidor/validacao.ts`); mudanças exigem mesma origem.
- O repositório é público: nada de e-mails, credenciais ou dados reais em commits.
- Nada pago e nenhuma publicação no Railway sem autorização do dono.
- Fora do escopo: despesas, mensagens automáticas no WhatsApp (só o link para abrir a conversa), lembretes, estoque, pacotes, notas fiscais, equipe, IA, voz.
- Texto de interface curto e direto ("Marcar", "Finalizar", "Faltou"); nada de "em breve".
