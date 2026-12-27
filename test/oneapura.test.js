// "Arquivos do OneApura" contra um servidor falso e uma pasta de verdade: o que importa aqui é o que fica na pasta que a
// Domínio lê, porque ela importa tudo o que encontrar.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const raiz = path.join(__dirname, '..', 'src', 'main');
const USER = 'u1';
const CHAVE = `oneapura.${USER}`;
const EMP = 'e0000000-0000-4000-8000-000000000001';
const EMP2 = 'e0000000-0000-4000-8000-000000000002';
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

async function montar(t, local = {}) {
    const srv = { entregas: [], empresas: [{ id: EMP, documento: '1', nome: 'ACME', codigo: '101', apelido: 'ACME' }], arquivos: {}, chamadas: [], corpoListar: null, falharConfirmar: false, status: [] };
    const s = http.createServer((req, res) => {
        const partes = [];
        req.on('data', d => partes.push(d));
        req.on('end', () => {
            const json = (o, st = 200) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
            if (req.method === 'GET') {
                srv.chamadas.push('baixar');
                const id = req.url.split('/').pop();
                res.end(zlib.gzipSync(JSON.stringify({ nome: 'x', arquivo: srv.arquivos[id] })));
                return;
            }
            const c = JSON.parse(Buffer.concat(partes).toString());
            srv.chamadas.push(c.acao);
            if (c.acao === 'listar') { srv.corpoListar = c; return json(srv.listar || { entregas: srv.entregas }); }
            if (c.acao === 'empresas') return json({ empresas: srv.empresas });
            if (c.acao === 'link') return json({ url: `http://127.0.0.1:${s.address().port}/storage/v1/object/sign/b/${c.entrega}` });
            if (c.acao === 'confirmar') return srv.falharConfirmar ? json({ error: 'x' }, 500) : json({ ok: true });
            return json({ ok: true });
        });
    });
    await new Promise(r => s.listen(0, '127.0.0.1', r));
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'oneapura-'));
    t.after(() => { s.close(); s.closeAllConnections?.(); fs.rmSync(pasta, { recursive: true, force: true }); });
    const dados = { [CHAVE]: { ativo: true, pasta, computadorId: 'c1', ...local } };
    process.env.DOCSENDER_API_URL = `http://127.0.0.1:${s.address().port}`;
    for (const k of Object.keys(require.cache)) if (k.startsWith(raiz)) delete require.cache[k];
    const dubles = {
        electron: { app: { isPackaged: false }, ipcMain: { handle() {} }, shell: {} },
        './armazenamento': { store: () => ({ get: (k, p) => structuredClone(dados[k] ?? p), set: (k, v) => { dados[k] = structuredClone(v); } }) },
        './ui': { sendToRenderer: (_, v) => srv.status.push(v) },
        './sessao': { ensureValidToken: async () => 'tok', getUserId: () => USER, invalidarToken() {} },
    };
    const original = Module._load;
    Module._load = function (pedido, pai, ...resto) {
        if (dubles[pedido] && pai?.filename?.startsWith(raiz)) return dubles[pedido];
        return original.call(this, pedido, pai, ...resto);
    };
    let mod;
    try { mod = require(path.join(raiz, 'oneapura.js')); } finally { Module._load = original; }
    const liberar = (id, texto, extra = {}) => {
        srv.arquivos[id] = texto;
        const e = { id, empresa: EMP, nome: 'ACME', mes: '2026-12', sha256: sha(texto), estado: 'liberada', dominio: { codigo: '101', apelido: 'ACME' }, ...extra };
        srv.entregas = [...srv.entregas.filter(x => x.empresa !== e.empresa || x.mes !== e.mes), e];
        return e;
    };
    const naRotina = () => fs.existsSync(path.join(pasta, 'OneApura'))
        ? fs.readdirSync(path.join(pasta, 'OneApura'), { recursive: true, withFileTypes: true }).filter(d => d.isFile()).map(d => path.relative(path.join(pasta, 'OneApura'), path.join(d.parentPath || d.path, d.name))).sort() : [];
    const anteriores = () => fs.existsSync(path.join(pasta, '_OneApura anteriores'))
        ? fs.readdirSync(path.join(pasta, '_OneApura anteriores'), { recursive: true }).map(String).filter(n => n.endsWith('.txt')) : [];
    const arq = (cod = '101-ACME', mes = '122026') => path.join(pasta, 'OneApura', cod, mes, 'OneApura.txt');
    return { srv, mod, dados, pasta, liberar, naRotina, anteriores, arq, rodar: () => { srv.chamadas = []; return mod.sincronizar(); }, ultimo: () => srv.status.at(-1) };
}

test('liberado cai na pasta do mês, é confirmado, e a rodada seguinte não baixa de novo', async (t) => {
    const m = await montar(t);
    const e = m.liberar('x1', '|0000|A|\r\n');
    await m.rodar();
    assert.equal(fs.readFileSync(m.arq(), 'utf8'), '|0000|A|\r\n');
    assert.deepEqual(m.naRotina(), [path.join('101-ACME', '122026', 'OneApura.txt')]);
    assert.ok(m.srv.chamadas.includes('confirmar'));
    assert.equal(m.srv.corpoListar.computador.empresas, null, 'todas as empresas');
    e.estado = 'entregue';
    await m.rodar();
    assert.deepEqual(m.srv.chamadas.sort(), ['empresas', 'listar']);
    assert.equal(m.ultimo().estado, 'ok');
});

test('versão nova troca o arquivo e guarda a anterior fora da pasta da rotina', async (t) => {
    const m = await montar(t);
    m.liberar('x1', 'v1'); await m.rodar();
    m.liberar('x2', 'v2'); await m.rodar();
    assert.equal(fs.readFileSync(m.arq(), 'utf8'), 'v2');
    assert.equal(m.naRotina().length, 1);
    assert.equal(m.anteriores().length, 1);
});

test('conteúdo diferente do liberado não entra e não apaga o que já estava', async (t) => {
    const m = await montar(t);
    m.liberar('x1', 'v1'); await m.rodar();
    m.liberar('x2', 'v2', { sha256: 'f'.repeat(64) }); await m.rodar();
    assert.ok(!m.srv.chamadas.includes('confirmar'));
    assert.match(m.ultimo().mensagem, /não confere/);
    // A primeira continua: a retirada só acontece com a nova em mãos.
    assert.equal(fs.readFileSync(m.arq(), 'utf8'), 'v1');
});

test('retirada da liberação tira da pasta; desmarcar a empresa também', async (t) => {
    const m = await montar(t);
    m.liberar('x1', 'v1'); await m.rodar();
    m.srv.entregas = []; await m.rodar();
    assert.deepEqual(m.naRotina(), []);
    assert.equal(m.anteriores().length, 1);
    m.liberar('x3', 'v3'); await m.rodar();
    m.dados[CHAVE].todas = false; m.dados[CHAVE].empresas = [EMP2];
    await m.rodar();
    assert.deepEqual(m.naRotina(), []);
    assert.deepEqual(m.srv.corpoListar.computador.empresas, [EMP2]);
});

test('código da empresa mudou: o arquivo muda de pasta', async (t) => {
    const m = await montar(t);
    m.liberar('x1', 'v1', { estado: 'entregue' }); await m.rodar();
    m.liberar('x1', 'v1', { estado: 'entregue', dominio: { codigo: '202', apelido: 'ACME' } }); await m.rodar();
    assert.deepEqual(m.naRotina(), [path.join('202-ACME', '122026', 'OneApura.txt')]);
});

test('queda antes de confirmar: confirma na rodada seguinte sem baixar outra vez', async (t) => {
    const m = await montar(t);
    m.liberar('x1', 'v1');
    m.srv.falharConfirmar = true; await m.rodar();
    assert.equal(m.ultimo().estado, 'aviso');
    m.srv.falharConfirmar = false; m.dados[CHAVE].gravados = {}; await m.rodar();
    assert.ok(m.srv.chamadas.includes('confirmar') && !m.srv.chamadas.includes('baixar'));
});

test('arquivo que alguém apagou depois de entregue não volta sozinho', async (t) => {
    const m = await montar(t);
    const e = m.liberar('x1', 'v1'); await m.rodar();
    e.estado = 'entregue'; fs.unlinkSync(m.arq()); await m.rodar();
    assert.deepEqual(m.naRotina(), []);
});

test('resposta estranha do servidor não esvazia a pasta', async (t) => {
    const m = await montar(t);
    m.liberar('x1', 'v1'); await m.rodar();
    m.srv.listar = { erro: 'manutenção' }; await m.rodar();
    assert.equal(m.ultimo().estado, 'erro');
    assert.equal(m.naRotina().length, 1);
});

test('outro arquivo na pasta do mês gera aviso, e as pastas dos dois últimos meses existem', async (t) => {
    const m = await montar(t);
    m.liberar('x1', 'v1'); await m.rodar();
    fs.writeFileSync(path.join(path.dirname(m.arq()), 'copia.txt'), 'z'); await m.rodar();
    assert.match(m.ultimo().mensagem, /outro arquivo/);
    assert.ok(fs.readdirSync(path.join(m.pasta, 'OneApura', '101-ACME')).length >= 2);
});

test('arquivo preso não derruba os outros e é tentado de novo', async (t) => {
    const m = await montar(t);
    m.liberar('x1', 'v1'); await m.rodar();
    m.liberar('x2', 'v2'); m.liberar('y1', 'outra', { empresa: EMP2, nome: 'BETA', dominio: { codigo: '102', apelido: 'BETA' } });
    const original = fs.promises.rename;
    fs.promises.rename = async (de, para) => { if (para === m.arq()) throw Object.assign(new Error('preso'), { code: 'EBUSY', syscall: 'rename' }); return original(de, para); };
    try { await m.rodar(); } finally { fs.promises.rename = original; }
    assert.match(m.ultimo().mensagem, /em uso/);
    assert.equal(fs.readFileSync(m.arq('102-BETA'), 'utf8'), 'outra');
    await m.rodar();
    assert.equal(fs.readFileSync(m.arq(), 'utf8'), 'v2');
});

test('desligado não consulta nada; desligar avisa o OneChat', async (t) => {
    const m = await montar(t, { ativo: false });
    await m.rodar();
    assert.deepEqual(m.srv.chamadas, []);
    await m.mod.salvar({ ativo: false, pasta: m.pasta, todas: true, empresas: [] });
    assert.deepEqual(m.srv.chamadas, ['parar']);
});
