# Estado atual

**Última atualização:** 2026-12-27

## Onde o projeto está

**2026-12-27 — 1.2.8 PUBLICADA e marcada como atual** (download conferido por SHA-256; não instalada numa máquina antes). Seção nova "Arquivos do OneApura"
(`src/main/oneapura.js`, `src/oneapura-tela.js`): põe na pasta da rotina da Domínio o arquivo liberado no OneChat.
Independente de "Baixar notas", que não mudou. 57 testes. `dist/DocSender Setup 1.2.8.exe`, 121.276.857 bytes, SHA-256
`0be3394144efdf7bd8ffcd8937ef452689897870f2ee0f338b242a08532b7dd9`. A 1.2.7 já era a atual em `app_versions` (medido em 27/12). Usa a
function `dominio-entregas`, no ar desde 27/12. Plano: `onechattotal/docs/plans/oneapura-dominio-rotina-automatica.md`.

**1.2.7 implementada, instalador gerado e conferido; foi a versão atual até 27/12.**
**Lacuna posterior confirmada em 04/12:** separar o XML original em `_Canceladas` NÃO automatiza
o cancelamento na Domínio. Falta entregar o XML do evento, já guardado no servidor. A fonte
oficial 12427 exige, para NFS-e nacional, nota regular antes do evento de cancelamento. Complementar
essa exportação e homologar cada modelo antes de anunciar importação automática de canceladas.
`dist/DocSender Setup 1.2.7.exe`, 121.272.732 bytes, SHA-256
`2236b6ccc2502fe9b60bf4b98b2de208114a34ba03133dd46298dcf1548272d0`.
app.asar com os arquivos finais conferidos e versão 1.2.7. Modelo Domínio
separa `NFe/Entradas`, `NFe/Saidas`, `NFCe/Saidas`, `CTe/Tomados`, `CTe/Emitidos`, `NFSe/Tomados` e
`NFSe/Prestados`, antes de Código-Apelido/MMAAAA. CT-e Outros e NFC-e recebida só para conferência;
canceladas, sem código e sem data fora das rotinas. Migração automática do histórico selecionado da
1.2.6 por chave, retomável; pastas vazias mês atual/anterior; aviso persistente de mês antigo.
Servidor publicado em 04/12 (`onexml-sincronizar` v37 + migration `20261204150000`), com campos
aditivos para não quebrar a 1.2.6. App bloqueia modelo Domínio se o servidor não anunciar layout 2.
**46 testes passam**; migração/colisão/retomada/papéis cobertos, UI isolada conferida. Falta instalar
e homologar na Domínio. Pausar rotinas antes de atualizar e reapontar uma por modelo/lado depois.
Plano canônico no onechattotal: docs/plans/docsender-pastas-dominio.md.

**2026-12-02 — 1.2.6 PUBLICADA e marcada como atual** (`app_versions`; antes era a 1.2.5, desde
2026-11-18). Subida pela API direto ao bucket `documentos` (`DocSenderSetup_v1.2.6.exe`, 121.271.024
bytes), e o `docsender-download` entrega esse arquivo (conferido). Não foi instalada numa máquina antes
de virar a atual. `dist/DocSender Setup 1.2.6.exe` (115,7 MB, sha256 `d25d2a0c…511f`).
É a 1.2.5 + **modelo de pastas "Domínio"** em "Baixar notas": `<pasta>\Código-Apelido\MMAAAA\` com
todos os tipos e lados juntos, que a rotina automática da Domínio importa. `_Canceladas\…` e
`_Sem codigo Dominio\NOME - doc\[IE …]\…` para empresa sem código. O código vem pronto do servidor
(`item.dominio`, cadastrado no OneChat em Empresas Clientes → "Importar os códigos da Domínio").
Quando o código muda ou chega, o histórico da empresa volta e cada arquivo é MOVIDO. Nota nova de mês
que a rotina não lê mais aparece num aviso na linha de status. 42 testes. Plano:
`onechattotal/docs/plans/docsender-pastas-dominio.md`.

**2026-11-15 — 1.2.5 gerada (publicada em 2026-11-18). A 1.2.3 e a 1.2.4 nunca foram publicadas.**
`dist/DocSender Setup 1.2.5.exe` (121 MB, sha256 `0e393a75…4a44`), conferido no `app.asar`. É a 1.2.2 +
"Baixar notas" + nome pelo número + **pastas `Ano › 10 - Outubro`** (mês pelo nome, com o número na
frente para ordenar) + **pasta por inscrição estadual** para cliente com mais de uma (produtor):
`IE 112366406 - FAZ. SANTA RITA`, `Sem inscrição`, `A classificar`. Nota reclassificada, ou cliente que
ganha a 2ª inscrição, tem o arquivo MOVIDO, sem baixar de novo. 39 testes.
Antes, na 1.2.4: **nome do arquivo pelo número da nota** (padrão; "Chave de acesso" é a outra opção).
O emitente entra no nome quando não é a própria empresa; nome repetido de OUTRA nota leva a chave
junto (conferido pelo conteúdo do XML); arquivo antigo pela chave é renomeado, não baixado de novo.
Publicação: Super Admin → DocSender → enviar o `.exe` (vai direto ao
`supabase.co`, por causa do teto de 100 MB do Cloudflare) → instalar numa máquina → "definir como atual".

"Baixar notas": seção nova que baixa
os XML do OneXml (NF-e, NFC-e, CT-e, NFS-e) para uma pasta, separados por empresa, mês, lado e tipo.
Código: `src/main/notas.js` (sincronização), `src/main/notas-caminhos.js` (pastas, testado),
`src/notas-tela.js` (tela), `sessao.getUserId()`. Servidor já em produção (`onexml-sincronizar`, no
`onechattotal`). Testes: 30 passam, incluindo `test/notas.test.js` (rodada completa contra servidor
falso). A tela abriu em desenvolvimento sem erro de script; **não testada com login real**. Falta
escolher o número da versão (a 1.3.0 estava reservada para a Fase 4), gerar o instalador e publicar.
Plano: `onechattotal/docs/plans/onexml-baixar-no-computador.md`.

**2026-10-30 — 1.2.1 gerada, não publicada.** `dist/DocSender Setup 1.2.1.exe` (121 MB), com o
`app.asar` conferido (traz `x-envio-tentativa` e "Documento reprocessado com sucesso"). É a 1.2.0 +
**reprocessamento**: cada arquivo que entra na pasta ganha um código (`tentativaId`); repetição
automática reusa o código e não reenvia; a mesma guia recolocada na pasta é reenviada com o mesmo
protocolo (plano em `onechattotal/docs/plans/docsender-reprocessamento.md`, servidor já em produção).
⚠️ Os escritórios estão na **1.1.4**: publicar a 1.2.1 leva junto tudo da 1.2.0, que só foi testada com
o login real nesta máquina. Publicação: Super Admin → DocSender → enviar o `.exe` (sobe para a raiz do
bucket `documentos` como `DocSenderSetup_v1.2.1.exe`, `is_current = false`) → baixar e instalar numa
máquina → "definir como atual". A 1.3.0 continua reservada para a Fase 4.

### Antes (2026-10-08)

Em produção nos escritórios a versão **1.1.4** (Electron 29). A **1.2.0** está na `main`
(commit `038f587`), com o instalador gerado em `dist/`, **ainda não publicado** no Super
Admin. Testada com o login real (cópia do perfil desta máquina, pastas vazias): a 1.2.0 leu
a senha salva pela 1.1.4, conectou e ligou o monitoramento.

A 1.2.0 cobre as fases 0, 1 e 2 do `docs/plano-melhorias.md`: código separado em
módulos, envio confiável (sem "Enviado" falso, pasta `_Pendentes`, reconexão sozinha,
fila pausada sem rede), segurança (CSP, texto externo só como texto, senha fora da tela,
Electron 44) e três correções de certificado.

## Em andamento

- [x] `documentos-upload` com 503 quando a IA falha: publicado em 2026-10-08 (versão 134).
- [ ] Publicar o instalador 1.2.0 pelo Super Admin do OneChat (`dist/DocSender Setup
      1.2.0.exe`, 116 MB; limite global de upload do projeto: 200 MB). O envio direto
      pela API foi bloqueado pelo modo automático do Claude Code.
- [ ] Atualizar o DocSender desta máquina: está em `C:\Program Files\DocSender`, e
      instalar por cima pede confirmação de administrador.

## Próximos passos

1. Instalar a 1.2.0 numa máquina real e conferir com o login de verdade: envio, pasta
   `_Pendentes`, aba Certificados.
2. Fase 4 (1.3.0): notificações do Windows, ícone de status na bandeja, sinal de vida para
   o painel, log em arquivo.
3. Fase 5 (1.4.0): melhorias de certificado.

## Pendências e bloqueios

- Atualização automática (Fase 3) adiada por decisão do Warley em 2026-10-08.
- `node-forge` tem alerta alto no `npm audit` sem correção publicada; o app não usa a
  parte afetada (verificação de assinatura RSA).

## Contexto que não está no código

- O DocSender está instalado e rodando **nesta máquina de desenvolvimento**, com pastas
  e credenciais reais. Teste sempre com `DOCSENDER_PERFIL` e, para envio,
  `DOCSENDER_API_URL` apontando para servidor falso (ver `AGENTS.md`).
- O DocSender desta máquina foi instalado para todos os usuários, em
  `C:\Program Files\DocSender`, mas a entrada de inicialização é do usuário
  (`HKCU\...\Run\electron.app.DocSender`). O instalador padrão é por usuário
  (`%LOCALAPPDATA%\Programs`): na hora de atualizar, escolha a mesma pasta, ou ficam
  duas instalações.
- O repositório fica em `C:\Users\Warley1\Documents\DocSender\DocSender`, fora de
  `D:\antigravity`, onde estão os outros projetos.
