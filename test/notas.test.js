// Rodada completa do "Baixar notas" contra um servidor falso local: marcador inicial, histórico
// da empresa marcada, links, download em gzip, pastas, e nota cancelada depois de baixada.
// Electron, electron-store e a sessão são substituídos por dublês — nada sai desta máquina.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const Module = require('module');

const DOC = '11796880000170';
const OUTRO = '22222222000122';
const USER = '0d6f3c1e-1111-4222-8333-944455556666';

function nota(id, chave, extra = {}) {
    return { id, chave, tipo: 'nfe', documento: DOC, lado: 'entrada', situacao: 'autorizada', mes: '2026-10', ...extra };
}

let ultimoStatus = null; // último 'notas-status' mandado para a tela

// Estado do servidor falso, mexido pelo teste entre as rodadas.
const srv = {
    ativo: true,
    global: [],       // itens devolvidos por `novidades` sem documento (uma vez)
    historico: [],    // itens devolvidos por `novidades` com documento
    pedidosLinks: [],
    chamadas: [],
    entregues: new Map(), // tudo que novidades já devolveu (para montar o link)
};

function servidor() {
    return http.createServer((req, res) => {
        let corpo = '';
        req.on('data', c => { corpo += c; });
        req.on('end', () => {
            const json = (b, s = 200) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); };
            if (req.method === 'GET' && req.url.startsWith('/storage/v1/object/sign/')) {
                const chave = req.url.split('/').pop().split('?')[0];
                res.writeHead(200, { 'Content-Type': 'application/gzip' });
                res.end(zlib.gzipSync(`<nfeProc><chNFe>${chave}</chNFe></nfeProc>`));
                return;
            }
            if (req.url !== '/functions/v1/onexml-sincronizar') return json({ error: 'rota' }, 404);
            assert.equal(req.headers.authorization, 'Bearer token-falso');
            const b = JSON.parse(corpo);
            srv.chamadas.push(b.acao + (b.documento ? `:${b.documento}` : ''));
            const cur = { em: '2026-11-15T00:00:00.000Z', id: null };
            if (b.acao === 'config') {
                return json({
                    ativo: srv.ativo, dominio_layout: srv.layout ?? 2, incluir_novas: false, modulos: { busca_xml: true, busca_nfse: true },
                    empresas: [
                        { documento: DOC, nome: 'ACME/GO LTDA', tipos_permitidos: ['nfe'], marcada: true, tipos: srv.tipos || ['nfe'], lados: ['entrada', 'saida'], multi_inscricao: !!srv.multi, dominio: srv.dominio || null, dominio_inscricoes: srv.inscricoes || [] },
                        { documento: OUTRO, nome: 'OUTRA', tipos_permitidos: ['nfe'], marcada: false, tipos: ['nfe'], lados: ['entrada', 'saida'] },
                    ],
                });
            }
            if (b.acao === 'inicio') return json({ cursores: { nfe: cur, nfse: cur, cte: cur } });
            if (b.acao === 'novidades') {
                const itens = b.documento ? srv.historico : srv.global;
                for (const n of itens) srv.entregues.set(n.id, n);
                if (!b.documento) srv.global = [];
                return json({ ativo: srv.ativo, itens, cursores: { nfe: cur, nfse: cur, cte: cur }, fim: true, nomes: { [DOC]: 'ACME/GO LTDA' } });
            }
            if (b.acao === 'links') {
                srv.pedidosLinks.push(...b.itens.map(i => i.id));
                const base = `http://127.0.0.1:${res.socket.localPort}`;
                const todos = [...srv.entregues.values()];
                return json({
                    links: b.itens.map(i => ({
                        tipo: i.tipo, id: i.id,
                        url: `${base}/storage/v1/object/sign/busca-xml/x/${(todos.find(n => n.id === i.id) || { chave: '0' }).chave}?token=t`,
                    })),
                });
            }
            return json({ error: 'acao' }, 400);
        });
    });
}

function carregarNotasComDubles(porta, dadosStore) {
    process.env.DOCSENDER_API_URL = `http://127.0.0.1:${porta}`;
    const raiz = path.join(__dirname, '..', 'src', 'main');
    const dubles = {
        electron: {
            app: { isPackaged: false },
            ipcMain: { handle() {} },
            shell: { openPath: async () => '' },
            safeStorage: { isEncryptionAvailable: () => false },
        },
        'electron-store': class { get(k, d) { return k in dadosStore ? dadosStore[k] : d; } set(k, v) { dadosStore[k] = v; } delete(k) { delete dadosStore[k]; } },
        [path.join(raiz, 'sessao.js')]: {
            ensureValidToken: async () => 'token-falso',
            invalidarToken() {},
            getUserId: () => USER,
        },
        [path.join(raiz, 'ui.js')]: { sendToRenderer(canal, dados) { if (canal === 'notas-status') ultimoStatus = dados; }, log() {} },
    };
    const original = Module._load;
    Module._load = function (pedido, pai, ...resto) {
        if (dubles[pedido]) return dubles[pedido];
        try {
            const resolvido = Module._resolveFilename(pedido, pai);
            if (dubles[resolvido]) return dubles[resolvido];
        } catch (e) { /* módulo nativo ou inexistente: segue o fluxo normal */ }
        return original.call(this, pedido, pai, ...resto);
    };
    for (const k of Object.keys(require.cache)) if (k.startsWith(raiz)) delete require.cache[k];
    try {
        return require(path.join(raiz, 'notas.js'));
    } finally {
        Module._load = original;
    }
}

test('rodada completa: histórico, novidades, pastas, gzip e cancelada movida', async () => {
    const s = servidor();
    await new Promise(r => s.listen(0, '127.0.0.1', r));
    const porta = s.address().port;
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'notas-'));
    const dadosStore = { [`notas.${USER}`]: { pasta, modelo: 'empresa' } };
    try {
        const notas = carregarNotasComDubles(porta, dadosStore);
        const A = '52261011871237000164550020000000011000000011';
        const B = '52261011871237000164550020000000021000000022';
        srv.historico = [nota('a0000000-0000-4000-8000-000000000001', A), nota('a0000000-0000-4000-8000-000000000002', B, { lado: 'saida' })];
        srv.global = [];

        await notas.sincronizar();

        const empresa = path.join(pasta, `ACME GO LTDA - ${DOC}`, '2026', '10 - Outubro');
        const arqA = path.join(empresa, 'Entrada', 'NF-e', `${A}.xml`);
        const arqB = path.join(empresa, 'Saida', 'NF-e', `${B}.xml`);
        assert.equal(fs.readFileSync(arqA, 'utf8'), `<nfeProc><chNFe>${A}</chNFe></nfeProc>`, 'XML gravado descompactado');
        assert.ok(fs.existsSync(arqB));
        assert.deepEqual(srv.chamadas, ['config', 'inicio', 'novidades', `novidades:${DOC}`, 'links']);
        const local = dadosStore[`notas.${USER}`];
        assert.equal(local.iniciados[DOC], true, 'histórico da empresa marcado como feito');
        assert.equal(local.iniciados[OUTRO], undefined, 'empresa desmarcada não recebe histórico');

        // Rodada 2: B foi cancelada depois de baixada; A volta (ex.: updated_at mexeu) e é pulada.
        srv.chamadas = []; srv.pedidosLinks = [];
        srv.global = [nota('a0000000-0000-4000-8000-000000000002', B, { lado: 'saida', situacao: 'cancelada' }),
            nota('a0000000-0000-4000-8000-000000000001', A)];
        await notas.sincronizar();
        assert.ok(!fs.existsSync(arqB), 'cancelada sai do lugar normal');
        assert.ok(fs.existsSync(path.join(empresa, 'Saida', 'NF-e', 'Canceladas', `${B}.xml`)), 'e vai para Canceladas');
        assert.deepEqual(srv.pedidosLinks, [], 'nada que já está na pasta pede link de novo');
        assert.deepEqual(srv.chamadas, ['config', 'novidades'], 'histórico não se repete');

        // Rodada 2b: as notas agora vêm com número. A, que já estava com o nome pela chave, só é
        // renomeada; D cai num nome já usado por OUTRA nota e leva a chave junto.
        srv.chamadas = []; srv.pedidosLinks = [];
        const D = '52261011871237000164550020000000991000000099';
        const arqNumeroA = path.join(empresa, 'Entrada', 'NF-e', 'NF-e 000001 serie 2 - SEIVA (11871237000164).xml');
        srv.global = [
            nota('a0000000-0000-4000-8000-000000000001', A, { numero: '1', serie: '2', emitente_doc: '11871237000164', emitente_nome: 'SEIVA' }),
        ];
        await notas.sincronizar();
        assert.ok(fs.existsSync(arqNumeroA), 'arquivo antigo renomeado para o número');
        assert.ok(!fs.existsSync(arqA), 'e o nome pela chave some');
        assert.deepEqual(srv.pedidosLinks, [], 'renomear não baixa de novo');

        srv.chamadas = []; srv.pedidosLinks = [];
        srv.global = [nota('a0000000-0000-4000-8000-000000000099', D, { numero: '1', serie: '2', emitente_doc: '11871237000164', emitente_nome: 'SEIVA' })];
        await notas.sincronizar();
        assert.equal(fs.readFileSync(arqNumeroA, 'utf8').includes(A), true, 'o arquivo de A não é sobrescrito');
        const arqD = arqNumeroA.replace(/\.xml$/, ` (${D}).xml`);
        assert.equal(fs.readFileSync(arqD, 'utf8'), `<nfeProc><chNFe>${D}</chNFe></nfeProc>`, 'D leva a chave no nome');

        // Rodada 3: desligado no servidor — não lista nada.
        srv.chamadas = []; srv.ativo = false;
        await notas.sincronizar();
        assert.deepEqual(srv.chamadas, ['config']);
    } finally {
        s.close();
        fs.rmSync(pasta, { recursive: true, force: true });
    }
});

test('produtor: ganha a 2ª inscrição e a nota muda de fazenda — o arquivo só é movido', async () => {
    const s = servidor();
    await new Promise(r => s.listen(0, '127.0.0.1', r));
    const porta = s.address().port;
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'notas-'));
    const dadosStore = { [`notas.${USER}`]: { pasta, modelo: 'empresa', formatoNome: 'chave' } };
    Object.assign(srv, { ativo: true, multi: false, global: [], historico: [], pedidosLinks: [], chamadas: [], entregues: new Map() });
    try {
        const notas = carregarNotasComDubles(porta, dadosStore);
        const P = '52261011871237000164550020000000771000000077';
        const id = 'b0000000-0000-4000-8000-000000000077';
        const empresa = path.join(pasta, `ACME GO LTDA - ${DOC}`);
        const arquivo = (...meio) => path.join(empresa, ...meio, '2026', '10 - Outubro', 'Entrada', 'NF-e', `${P}.xml`);

        // 1. Uma inscrição só: sem o nível de inscrição.
        srv.historico = [nota(id, P)];
        await notas.sincronizar();
        assert.ok(fs.existsSync(arquivo()), 'sem pasta de inscrição');
        assert.equal(srv.pedidosLinks.length, 1);

        // 2. O cliente ganhou a 2ª inscrição: o histórico volta e a nota vai para a pasta da fazenda.
        srv.multi = true; srv.pedidosLinks = [];
        srv.historico = [nota(id, P, { inscricao: { classe: 'inscricao', ie: '112366406', nome: 'FAZ. SANTA RITA' } })];
        await notas.sincronizar();
        assert.ok(fs.existsSync(arquivo('IE 112366406 - FAZ. SANTA RITA')), 'foi para a pasta da inscrição');
        assert.ok(!fs.existsSync(arquivo()), 'e saiu do lugar antigo');
        assert.deepEqual(srv.pedidosLinks, [], 'sem baixar de novo');

        // 3. A NFS-e/NF-e foi reclassificada para outra fazenda: muda de pasta outra vez.
        srv.global = [nota(id, P, { inscricao: { classe: 'inscricao', ie: '115402462', nome: 'FAZ. TABOCA' } })];
        await notas.sincronizar();
        assert.ok(fs.existsSync(arquivo('IE 115402462 - FAZ. TABOCA')), 'foi para a outra fazenda');
        assert.ok(!fs.existsSync(arquivo('IE 112366406 - FAZ. SANTA RITA')), 'e saiu da anterior');
        assert.deepEqual(srv.pedidosLinks, [], 'ainda sem baixar de novo');
    } finally {
        s.close();
        fs.rmSync(pasta, { recursive: true, force: true });
    }
});

test('Domínio: sem código, código que chega, código que muda, cancelada e nota de mês velho', async () => {
    const s = servidor();
    await new Promise(r => s.listen(0, '127.0.0.1', r));
    const porta = s.address().port;
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'notas-'));
    const dadosStore = { [`notas.${USER}`]: { pasta, modelo: 'dominio', formatoNome: 'chave' } };
    Object.assign(srv, { ativo: true, multi: false, dominio: null, global: [], historico: [], pedidosLinks: [], chamadas: [], entregues: new Map() });
    try {
        const notas = carregarNotasComDubles(porta, dadosStore);
        const A = '52261111871237000164550020000000111000000011';
        const idA = 'c0000000-0000-4000-8000-000000000011';
        const agora = new Date();
        const mesAtual = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
        const comp = `${mesAtual.slice(5)}${mesAtual.slice(0, 4)}`;
        const arq = (...pastas) => path.join(pasta, ...pastas, comp, `${A}.xml`);

        // 1. Sem código: vai para "_Sem codigo Dominio", e a tela avisa.
        srv.historico = [nota(idA, A, { mes: mesAtual, dominio: null })];
        await notas.sincronizar();
        assert.ok(fs.existsSync(arq('_Sem codigo Dominio', 'NFe', 'Entradas', `ACME GO LTDA - ${DOC}`)), 'pasta da empresa sem código');
        assert.match(ultimoStatus.mensagem, /1 empresa\(s\) sem código da Domínio/);

        // 2. O código chegou: o histórico volta e o arquivo é MOVIDO para Código-Apelido.
        srv.dominio = { codigo: 96, apelido: 'ACASSIA COMERCIO' }; srv.pedidosLinks = [];
        srv.historico = [nota(idA, A, { mes: mesAtual, dominio: srv.dominio })];
        await notas.sincronizar();
        assert.ok(fs.existsSync(arq('NFe', 'Entradas', '96-ACASSIA COMERCIO')), 'foi para 96-ACASSIA COMERCIO');
        assert.ok(!fs.existsSync(arq('_Sem codigo Dominio', 'NFe', 'Entradas', `ACME GO LTDA - ${DOC}`)), 'e saiu da "sem código"');
        assert.deepEqual(srv.pedidosLinks, [], 'sem baixar de novo');
        assert.doesNotMatch(ultimoStatus.mensagem, /sem código/);

        // 3. O código mudou na Domínio: move de novo.
        srv.dominio = { codigo: 812, apelido: 'ACASSIA' };
        srv.historico = [nota(idA, A, { mes: mesAtual, dominio: srv.dominio })];
        await notas.sincronizar();
        assert.ok(fs.existsSync(arq('NFe', 'Entradas', '812-ACASSIA')), 'foi para 812-ACASSIA');
        assert.ok(!fs.existsSync(arq('NFe', 'Entradas', '96-ACASSIA COMERCIO')), 'e saiu da pasta do código antigo');
        assert.deepEqual(srv.pedidosLinks, [], 'ainda sem baixar de novo');

        // 4. Cancelada: vai para "_Canceladas", fora do alcance da rotina.
        srv.global = [nota(idA, A, { mes: mesAtual, dominio: srv.dominio, situacao: 'cancelada' })];
        await notas.sincronizar();
        assert.ok(fs.existsSync(arq('_Canceladas', 'NFe', 'Entradas', '812-ACASSIA')), 'cancelada em _Canceladas');
        assert.ok(!fs.existsSync(arq('NFe', 'Entradas', '812-ACASSIA')));

        // 5. Nota nova de um mês que a rotina não lê mais: baixa e avisa.
        const V = '52250111871237000164550020000000221000000022';
        srv.global = [nota('c0000000-0000-4000-8000-000000000022', V, { mes: '2025-01', dominio: srv.dominio })];
        await notas.sincronizar();
        assert.ok(fs.existsSync(path.join(pasta, 'NFe', 'Entradas', '812-ACASSIA', '012025', `${V}.xml`)));
        assert.match(ultimoStatus.mensagem, /notas de meses que a rotina da Domínio não lê mais.*812-ACASSIA · 012025/);
        assert.equal(ultimoStatus.estado, 'aviso');
        await notas.sincronizar();
        assert.match(ultimoStatus.mensagem, /012025/, 'aviso de mês antigo persiste');
    } finally {
        s.close();
        fs.rmSync(pasta, { recursive: true, force: true });
    }
});

test('Domínio 1.2.6 → 1.2.7: migra histórico, CT-e por papel, colisão e retomada sem baixar', async () => {
    const s = servidor();
    await new Promise(r => s.listen(0, '127.0.0.1', r));
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'notas-migracao-'));
    const codigo = { codigo: 96, apelido: 'ACASSIA' };
    const legado = path.join(pasta, '96-ACASSIA', '112026');
    const lista = [
        nota('1', '1001', { tipo: 'nfe', lado: 'entrada' }),
        nota('2', '1002', { tipo: 'nfe', lado: 'saida' }),
        nota('3', '1003', { tipo: 'nfce', lado: 'saida' }),
        nota('4', '1004', { tipo: 'cte', lado_cte: 'entrada' }),
        nota('5', '1005', { tipo: 'cte', lado: 'saida', lado_cte: 'saida' }),
        nota('6', '1006', { tipo: 'nfse', lado: 'entrada' }),
        nota('7', '1007', { tipo: 'nfse', lado: 'saida' }),
        nota('8', '1008', { tipo: 'cte', lado_cte: 'outros' }),
    ].map(n => ({ ...n, dominio: codigo, mes: '2026-11' }));
    const dados = { [`notas.${USER}`]: { pasta, modelo: 'dominio', formatoNome: 'chave', iniciados: { [DOC]: true } } };
    Object.assign(srv, { layout: 2, ativo: true, multi: false, tipos: ['nfe', 'nfce', 'cte', 'nfse'], dominio: codigo, inscricoes: [{ codigo: 165, apelido: 'FAZENDA', ie: '1' }], global: [], historico: lista, pedidosLinks: [], chamadas: [], entregues: new Map() });
    try {
        fs.mkdirSync(legado, { recursive: true });
        for (const n of lista) fs.writeFileSync(path.join(legado, `${n.chave}.xml`), `<XML>${n.chave}</XML>`);
        // Um arquivo já chegou ao destino antes de uma interrupção, mas a cópia antiga ficou.
        const destino = path.join(pasta, 'NFe', 'Entradas', '96-ACASSIA', '112026', '1001.xml');
        fs.mkdirSync(path.dirname(destino), { recursive: true });
        fs.writeFileSync(destino, '<XML>1001</XML>');
        // Outra chave já ocupa o nome de destino da NF-e de saída: preservar e usar sufixo.
        const colisao = path.join(pasta, 'NFe', 'Saidas', '96-ACASSIA', '112026', '1002.xml');
        fs.mkdirSync(path.dirname(colisao), { recursive: true });
        fs.writeFileSync(colisao, '<XML>9999</XML>');
        const notas = carregarNotasComDubles(s.address().port, dados);
        await notas.sincronizar();
        assert.deepEqual(srv.pedidosLinks, []);
        assert.deepEqual(fs.readdirSync(legado), [], 'sem cópias na estrutura antiga');
        for (const [indice, rota] of ['NFe/Entradas', 'NFe/Saidas', 'NFCe/Saidas', 'CTe/Tomados', 'CTe/Emitidos', 'NFSe/Tomados', 'NFSe/Prestados', 'CTe/Outros'].entries()) {
            const n = lista[indice];
            const nome = n.chave === '1002' ? '1002 (1002).xml' : `${n.chave}.xml`;
            assert.equal(fs.readFileSync(path.join(pasta, ...rota.split('/'), '96-ACASSIA', '112026', nome), 'utf8'), `<XML>${n.chave}</XML>`);
        }
        assert.equal(fs.readFileSync(colisao, 'utf8'), '<XML>9999</XML>');
        const agora = new Date();
        const anterior = new Date(agora.getFullYear(), agora.getMonth() - 1, 1);
        for (const d of [agora, anterior]) {
            const comp = `${String(d.getMonth() + 1).padStart(2, '0')}${d.getFullYear()}`;
            assert.ok(fs.existsSync(path.join(pasta, 'CTe', 'Tomados', '165-FAZENDA', comp)), 'fazenda sem nota tem pasta');
        }
        assert.equal(dados[`notas.${USER}`].reorganizando, false);
        srv.global = [{ ...lista[7], lado_cte: 'entrada' }];
        await notas.sincronizar();
        assert.ok(!fs.existsSync(path.join(pasta, 'CTe', 'Outros', '96-ACASSIA', '112026', '1008.xml')));
        assert.ok(fs.existsSync(path.join(pasta, 'CTe', 'Tomados', '96-ACASSIA', '112026', '1008.xml')), 'CT-e reclassificado é movido');
        await notas.sincronizar();
        assert.deepEqual(srv.pedidosLinks, [], 'reexecução sem download');
    } finally {
        s.close(); fs.rmSync(pasta, { recursive: true, force: true });
        srv.tipos = null; srv.inscricoes = [];
    }
});

test('Domínio: servidor antigo bloqueia antes de mover ou criar diretório', async () => {
    const s = servidor();
    await new Promise(r => s.listen(0, '127.0.0.1', r));
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'notas-contrato-'));
    Object.assign(srv, { layout: 1, ativo: true, chamadas: [] });
    try {
        const notas = carregarNotasComDubles(s.address().port, { [`notas.${USER}`]: { pasta, modelo: 'dominio' } });
        await notas.sincronizar();
        assert.equal(ultimoStatus.estado, 'erro');
        assert.match(ultimoStatus.mensagem, /servidor precisa/);
        assert.deepEqual(fs.readdirSync(pasta), []);
        assert.deepEqual(srv.chamadas, ['config']);
    } finally {
        srv.layout = 2;
        s.close(); fs.rmSync(pasta, { recursive: true, force: true });
    }
});

test('Domínio: duas notas com mesmo nome na mesma página preservam os dois XMLs', async () => {
    const s = servidor();
    await new Promise(r => s.listen(0, '127.0.0.1', r));
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'notas-colisao-'));
    const dominio = { codigo: 96, apelido: 'ACASSIA' };
    Object.assign(srv, { layout: 2, ativo: true, dominio, global: [], historico: [
        nota('colisao1','12345',{numero:'42',serie:'1',emitente_doc:DOC,dominio}),
        nota('colisao2','67890',{numero:'42',serie:'1',emitente_doc:DOC,dominio}),
    ], pedidosLinks: [], chamadas: [], entregues: new Map() });
    try {
        const notas=carregarNotasComDubles(s.address().port,{[`notas.${USER}`]:{pasta,modelo:'dominio',formatoNome:'numero'}});
        await notas.sincronizar();
        const onde=path.join(pasta,'NFe','Entradas','96-ACASSIA','102026');
        assert.match(fs.readFileSync(path.join(onde,'NF-e 000042 serie 1.xml'),'utf8'),/12345/);
        assert.match(fs.readFileSync(path.join(onde,'NF-e 000042 serie 1 (67890).xml'),'utf8'),/67890/);
    } finally {
        s.close(); fs.rmSync(pasta,{recursive:true,force:true});
    }
});
