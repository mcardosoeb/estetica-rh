# Ligar o app ao Google Agenda

Guia para quem não é da área. Leva uns 15 minutos e não custa nada: o Google Cloud é gratuito para
este uso, e o app só usa a API oficial do Google Agenda (sem serviço pago).

Você vai criar um "projeto" no Google Cloud. Ele dá ao app duas coisas: o login com Google (só entra
quem está na lista de e-mails autorizados) e a permissão para ler e gravar na agenda.

## Qual conta Google usar

O projeto deve ser criado **logado na mesma conta que vai usar o app**, porque vamos usar o modo
**Pessoal**: só a conta que criou o projeto consegue entrar e conectar a agenda. Em troca, não precisa
de verificação do Google e a conexão não vence a cada 7 dias.

- **Agora, para testar:** crie o projeto com a conta Google de teste. Nunca teste com a conta da Rafaela.
- **Depois, para ela usar de verdade:** crie outro projeto, igual, logado na conta Google dela (ela pode
  estar junto, no computador dela). Aí troque as variáveis no Railway pelas do projeto novo.

## Passo 1: criar o projeto

1. Abra https://console.cloud.google.com e confira, no canto de cima, se é a conta certa.
2. Clique no seletor de projetos (ao lado do logo do Google Cloud) e em **Novo projeto**.
3. Nome: `Agenda Rafaela Holsbach`. Clique em **Criar** e espere aparecer a notificação. Confira se o
   projeto selecionado no topo é o `Agenda Rafaela Holsbach`.

## Passo 2: ligar a API do Google Agenda

1. Abra https://console.cloud.google.com/apis/library/calendar-json.googleapis.com
2. Clique em **Ativar**.

## Passo 3: configurar o login (Google Auth Platform)

1. Abra https://console.cloud.google.com/auth/overview e clique em **Primeiros passos** (Get started).
2. **Informações do app:** nome `Rafaela Holsbach Estética` (é o nome que aparece na tela de login do Google);
   e-mail de suporte: a própria conta.
3. **Público** (Audience): escolha **Pessoal** (Personal). Essa escolha não pode ser trocada depois.
4. **Informações de contato:** o mesmo e-mail.
5. Aceite a política de dados de usuário e clique em **Criar**.

Se a opção **Pessoal** não aparecer, veja "Sem o modo Pessoal" no fim deste guia.

## Passo 4: dizer quais permissões o app usa

1. Abra https://console.cloud.google.com/auth/scopes (Acesso a dados).
2. Clique em **Adicionar ou remover escopos** e marque estes dois (dá para colar o endereço no campo
   "Adicionar escopos manualmente"):
   - `https://www.googleapis.com/auth/calendar.calendarlist.readonly` (ver a lista de agendas)
   - `https://www.googleapis.com/auth/calendar.events.owned` (criar, mudar e apagar eventos nas agendas dela)
3. Clique em **Atualizar** e depois em **Salvar**.

O app não pede acesso a e-mails, contatos, Drive nem a agendas de outras pessoas.

## Passo 5: criar a credencial do app

1. Abra https://console.cloud.google.com/auth/clients e clique em **Criar cliente**.
2. Tipo de aplicativo: **Aplicativo da Web**. Nome: `Agenda Rafaela Holsbach`.
3. Em **URIs de redirecionamento autorizados**, adicione o endereço do app no Railway seguido de
   `/api/google/retorno`. Exemplo: `https://seu-app.up.railway.app/api/google/retorno`
   (use o seu endereço de verdade). Para testar no computador, adicione também
   `http://localhost:3000/api/google/retorno`.
4. Clique em **Criar**.
5. **Importante:** a janela mostra o **ID do cliente** e a **Chave secreta do cliente**. A chave secreta só
   aparece inteira agora. Clique em **Baixar JSON** e guarde o arquivo num lugar seguro (não mande por
   WhatsApp nem e-mail, e não coloque no GitHub).

Mudanças nesses endereços podem levar de 5 minutos a algumas horas para valer.

## Passo 6: colocar as credenciais no Railway

No Railway, abra o serviço do app, vá em **Variables** e cadastre:

| Variável | O que colocar |
| --- | --- |
| `GOOGLE_CLIENT_ID` | o ID do cliente (termina em `.apps.googleusercontent.com`) |
| `GOOGLE_CLIENT_SECRET` | a chave secreta do cliente |
| `CHAVE_CRIPTOGRAFIA` | uma chave aleatória para proteger os tokens (veja abaixo) |
| `URL_BASE` | o endereço do app, sem barra no fim (ex.: `https://seu-app.up.railway.app`) |
| `EMAILS_AUTORIZADOS` | o e-mail da conta que criou o projeto (pode ter mais de um, separados por vírgula) |
| `DATA_DIR` | o caminho do volume onde ficam os dados (ex.: `/data`) |

Para gerar a `CHAVE_CRIPTOGRAFIA`, rode no computador (com o Node instalado):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Guarde essa chave: se ela mudar, o app pede para conectar o Google de novo (os dados da agenda não se perdem).

## Passo 7: testar

1. Abra o app e toque em **Entrar com Google**. Entre com a conta que criou o projeto.
2. Vá em **Ajustes > Google Agenda > Conectar Google Agenda** e deixe as duas permissões marcadas.
3. Escolha a agenda. Pronto.
4. Marque um horário no app: em poucos segundos ele aparece no Google Agenda, sem convite para ninguém.
5. Mude o horário desse evento no Google Agenda: o app segue em até um minuto (ou toque em
   **Sincronizar agora**) e mostra um aviso em Hoje.
6. Apague um evento do app no Google Agenda: ele sai da agenda do app, com aviso.
7. Crie um compromisso pessoal no Google Agenda: ele aparece no app e bloqueia aquele horário.

Na demonstração também dá para conectar, mas só com a conta de teste. Com o Google conectado, a
demonstração passa a pedir login (para ninguém de fora ver os compromissos dessa conta).

## O que o app faz e não faz na agenda

- Cria eventos para os atendimentos marcados no app, com o nome da cliente e o procedimento. Sem convidados:
  o Google nunca manda convite nem e-mail para a cliente.
- Só muda ou apaga eventos que ele mesmo criou, ou um compromisso seu que você transformou em atendimento.
  Os seus eventos pessoais nunca são alterados.
- O Google é a referência: se você mudar ou apagar um evento lá, o app segue e avisa. Se mudarem
  dos dois lados ao mesmo tempo, fica o horário do Google.
- Se a internet cair, o que você fez no app fica "esperando" e vai sozinho quando a conexão voltar. O app nunca
  mostra como enviado o que não foi.
- **Desconectar** (em Ajustes) tira o acesso do app na hora e não apaga nada do Google Agenda.

## Problemas comuns

- **"Essa conta Google não está autorizada":** o e-mail não está em `EMAILS_AUTORIZADOS`.
- **Erro `redirect_uri_mismatch` na tela do Google:** o endereço do passo 5 não é igual ao do app
  (confira `https`, o nome e o `/api/google/retorno`). Depois de corrigir, espere alguns minutos.
- **Erro `client_user_mismatch`:** no modo Pessoal, só a conta que criou o projeto pode entrar.
- **"Faltou permitir o acesso à agenda":** na tela do Google, as duas caixas de permissão precisam ficar marcadas.
- **"A autorização do Google venceu":** acontece no modo de teste (veja abaixo). Toque em **Conectar de novo**;
  nada se perde.

## Sem o modo Pessoal

Se a sua conta não mostrar a opção Pessoal, escolha **Externo** (External). O app fica "Em teste":

- Em **Público** (Audience), adicione a conta em **Usuários de teste**.
- Enquanto estiver "Em teste", a conexão vence **7 dias** depois de cada autorização. O app avisa em Ajustes,
  e basta tocar em **Conectar de novo**.
- Para não vencer, o projeto precisa ir para **Em produção** (botão **Publicar app** em Público). Como o app
  não passou pela verificação do Google, aparece uma tela "O Google não verificou este app" na hora de
  conectar: toque em **Avançado** e em **Acessar Rafaela Holsbach Estética**. Em produção a conexão não vence a cada 7 dias.
  Algumas contas estão com o botão **Publicar app** desativado; nesse caso, fica em teste e reconecta
  uma vez por semana.
