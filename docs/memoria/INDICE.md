<!-- GERADO POR scripts/gerar-indice-memoria.mjs — NÃO EDITE À MÃO -->

# Índice da memória do projeto

Os três arquivos abaixo **não** são carregados automaticamente na sessão:
são append-only e crescem a cada sessão. Use este índice para achar a seção
e leia **só a faixa de linhas**:

```bash
sed -n '112,160p' docs/memoria/decisoes.md
```

Para procurar por assunto quando o título não bastar:

```bash
grep -n -i "palavra" docs/memoria/*.md
```

Regravar este índice depois de escrever na memória:
`node scripts/gerar-indice-memoria.mjs`

## docs/memoria/estado-atual.md

Foto do agora: onde o projeto está, o que está em andamento, pendências. — 8 KB, 5 seções.

- `5-85` — Onde o projeto está
- `86-94` — Em andamento
- `95-102` — Próximos passos
- `103-108` — Pendências e bloqueios
- `109-121` — Contexto que não está no código

## docs/memoria/decisoes.md

Append-only. Por que cada escolha foi feita, em ordem cronológica inversa. — 7 KB, 10 seções.

- `8-21` — 2026-12-04 — Domínio por modelo/lado na 1.2.7
- `22-39` — 2026-11-15 — "Baixar notas": a tela é do app, a escolha é do servidor, a pasta é do computador
- `40-58` — 2026-10-08 — Visual novo: marca OneChat, tema claro e escuro
- `59-70` — 2026-10-08 — Atualização automática adiada
- `71-82` — 2026-10-08 — PDF sem cliente identificado vai para `_Pendentes`
- `83-95` — 2026-10-08 — Falha da IA no upload responde 503
- `96-104` — 2026-10-08 — Testes com o executor nativo do Node
- `105-113` — 2026-10-08 — Processo principal dividido em `src/main/`
- `114-122` — 2026-08-09 — Supabase próprio do OneChat
- `123-129` — 2026-07-05 — Electron com instalador NSIS por usuário

## docs/memoria/armadilhas.md

Append-only. O que já quebrou e o que a aparência esconde. — 5 KB, 9 seções.

- `3-15` — Migrar Domínio exige procurar estrutura antiga e reservar nomes pendentes (2026-12-04)
- `16-38` — Pasta de rede (inclusive unidade mapeada) trava o app inteiro com `fs.watch`
- `39-48` — HTTP 200 do `documentos-processar` não quer dizer que o documento saiu
- `49-57` — `empresa_encontrada: false` mistura três casos
- `58-64` — Limite de tamanho: o servidor aceita 10 MB
- `65-73` — Rodar o app de desenvolvimento usa o perfil do app instalado
- `74-80` — `ELECTRON_RUN_AS_NODE=1` no terminal do VS Code
- `81-88` — Login manual não liga o monitoramento sozinho
- `89-94` — electron-builder 26 recusa `win.publisherName`
