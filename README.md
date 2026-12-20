# Rafaela Holsbach Estética: agenda

Agenda de trabalho para uma esteticista que atende sozinha. Funciona junto com o Google Agenda:
marca, mostra o dia, registra o tempo real de cada atendimento e o pagamento, e aprende quanto tempo
cada cliente costuma levar. Tem um modo de demonstração com dados fictícios.

O nome do app é o da estética e muda num lugar só: `src/lib/config.ts`.

## Rodar no computador

Precisa do Node.js 22 ou mais novo.

```bash
npm install
npm run dev
```

Abra http://localhost:3000. Sem nenhuma configuração, o app abre a demonstração.

## Variáveis de ambiente

Veja `.env.example`. Para os dados reais é preciso configurar o login do Google
(passo a passo em `docs/google-agenda.md`).

## Licenças

A fonte Archivo é distribuída sob a SIL Open Font License (`docs/licencas/Archivo-OFL.txt`).
A logo pertence a Rafaela Holsbach Estética.
