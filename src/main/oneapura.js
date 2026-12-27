// "Arquivos do OneApura": grava na pasta da Rotina Automática da Domínio o arquivo que o escritório liberou no OneChat.
// Plano: onechattotal/docs/plans/oneapura-dominio-rotina-automatica.md.
//
// É independente de "Baixar notas" (notas.js): outra lista de empresas, outra pasta, outra rotina na Domínio. Nada daqui
// lê ou altera a configuração de lá. A escolha é deste computador, por usuário do OneChat, em `oneapura.<id do usuário>`.
//
//   <pasta>\OneApura\<Código-Apelido>\<MMAAAA>\OneApura.txt              ← a rotina importa TUDO o que houver aqui
//   <pasta>\_OneApura anteriores\<Código-Apelido>\<MMAAAA>\<quando>.txt  ← versão trocada ou retirada
//
// Por isso há um arquivo só, de nome fixo, e o temporário fica fora da pasta da rotina: a Domínio nunca vê arquivo pela metade.

const { ipcMain, shell } = require('electron');
const axios = require('axios');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { promisify } = require('util');

const { API_BASE_URL, API_KEY } = require('./config');
const { store } = require('./armazenamento');
const { sendToRenderer } = require('./ui');
const sessao = require('./sessao');
const { classifyFailure, responseErrorText } = require('./erros');
const { existe, hashArquivo, estaDentroDe } = require('./arquivos');
const { competenciaDominio, pastaCodigoDominio } = require('./notas-caminhos');

const gunzip = promisify(zlib.gunzip);
const FUNCAO = `${API_BASE_URL}/functions/v1/dominio-entregas`;
const INTERVALO_MS = 10 * 60 * 1000;
const PRIMEIRA_RODADA_MS = 25 * 1000;
const PASTA_ROTINA = 'OneApura';
const PASTA_ANTERIORES = '_OneApura anteriores';
const NOME_ARQUIVO = 'OneApura.txt';
const EM_USO = ['EBUSY', 'EPERM', 'EACCES'];

let timer = null;
let rodando = false;
let pedirDeNovo = false;
let status = { estado: 'parado', mensagem: '' };

function atualizarStatus(parcial) {
    status = { ...status, ...parcial };
    sendToRenderer('oneapura-status', status);
}

const chaveLocal = (userId) => `oneapura.${userId}`;
function lerLocal(userId) {
    return { ativo: false, pasta: '', todas: true, empresas: [], computadorId: '', gravados: {}, ...store().get(chaveLocal(userId), {}) };
}
function gravarLocal(userId, local) {
    store().set(chaveLocal(userId), local);
}
const nomeComputador = () => (os.hostname() || 'Computador').slice(0, 80);

// ---------------------------------------------------------------- servidor

async function chamar(corpo) {
    for (let tentativa = 0; ; tentativa++) {
        const token = await sessao.ensureValidToken();
        try {
            const res = await axios.post(FUNCAO, corpo, {
                headers: { apikey: API_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                timeout: 60000,
            });
            return res.data;
        } catch (e) {
            if (tentativa === 0 && classifyFailure(e) === 'auth') { sessao.invalidarToken(); continue; }
            throw e;
        }
    }
}

// O link assinado tem de apontar para o armazenamento do próprio OneChat.
function linkConfiavel(url) {
    try {
        const u = new URL(url);
        return u.origin === new URL(API_BASE_URL).origin && u.pathname.startsWith('/storage/v1/object/sign/');
    } catch (e) {
        return false;
    }
}

const sha256 = (conteudo) => crypto.createHash('sha256').update(conteudo).digest('hex');

// O servidor guarda um JSON compactado com o TXT dentro. Só passa se o conteúdo for exatamente o que foi liberado.
async function baixarTxt(entrega) {
    const { url } = await chamar({ acao: 'link', entrega: entrega.id });
    if (!linkConfiavel(url)) throw new Error('Endereço do arquivo não reconhecido.');
    const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 120000, maxRedirects: 0 });
    const buf = Buffer.from(res.data);
    const texto = buf[0] === 0x1f && buf[1] === 0x8b ? await gunzip(buf) : buf;
    const { arquivo } = JSON.parse(texto.toString('utf8'));
    if (typeof arquivo !== 'string') throw new Error('O arquivo recebido veio incompleto.');
    const conteudo = Buffer.from(arquivo, 'utf8');
    if (sha256(conteudo) !== entrega.sha256) throw new Error('O arquivo recebido não confere com o liberado.');
    return conteudo;
}

// ---------------------------------------------------------------- pastas

function pastaDoMes(base, codigo, mes) {
    const dir = path.join(base, PASTA_ROTINA, codigo, competenciaDominio(mes));
    if (!estaDentroDe(base, dir)) throw new Error('Pasta da Domínio inválida.');
    return dir;
}

// Guarda uma cópia do arquivo que vai sair da pasta da rotina.
async function guardarAnterior(base, arquivo) {
    const relativo = path.relative(path.join(base, PASTA_ROTINA), path.dirname(arquivo));
    const dir = path.join(base, PASTA_ANTERIORES, relativo);
    if (!estaDentroDe(base, dir)) throw new Error('Pasta da Domínio inválida.');
    await fs.promises.mkdir(dir, { recursive: true });
    const quando = new Date().toISOString().replace(/[:.]/g, '-');
    await fs.promises.copyFile(arquivo, path.join(dir, `${quando}.txt`));
}

// Tira da pasta da rotina o que este app pôs. Se o conteúdo mudou, alguém mexeu: guarda do mesmo jeito.
async function retirar(base, arquivo) {
    if (!estaDentroDe(path.join(base, PASTA_ROTINA), arquivo) || !(await existe(arquivo))) return false;
    await guardarAnterior(base, arquivo);
    await fs.promises.unlink(arquivo);
    return true;
}

async function colocar(base, destino, conteudo) {
    const dirTmp = path.join(base, PASTA_ANTERIORES);
    await fs.promises.mkdir(dirTmp, { recursive: true });
    await fs.promises.mkdir(path.dirname(destino), { recursive: true });
    const tmp = path.join(dirTmp, `${crypto.randomUUID()}.parcial`);
    try {
        await fs.promises.writeFile(tmp, conteudo);
        if (await existe(destino)) await guardarAnterior(base, destino);
        await fs.promises.rename(tmp, destino); // mesmo disco: a troca é de uma vez só
    } catch (e) {
        await fs.promises.unlink(tmp).catch(() => {});
        throw e;
    }
}

function mesesDaRotina(agora = new Date()) {
    return [0, 1].map(n => {
        const d = new Date(agora.getFullYear(), agora.getMonth() - n, 1);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    });
}

// ---------------------------------------------------------------- rodada

async function rodada() {
    let userId;
    try {
        await sessao.ensureValidToken();
        userId = sessao.getUserId();
    } catch (e) {
        return; // sem sessão: nada a fazer
    }
    if (!userId) return;
    const local = lerLocal(userId);
    if (!local.ativo) { atualizarStatus({ estado: 'desligado', mensagem: '' }); return; }
    if (!local.pasta) { atualizarStatus({ estado: 'sem-pasta', mensagem: 'Escolha a pasta para começar.' }); return; }

    atualizarStatus({ estado: 'sincronizando', mensagem: 'Procurando arquivos liberados…' });
    const [{ entregas }, { empresas }] = await Promise.all([
        chamar({ acao: 'listar', computador: { id: local.computadorId, nome: nomeComputador(), empresas: local.todas ? null : local.empresas } }),
        chamar({ acao: 'empresas' }),
    ]);
    // Resposta fora do formato não pode ser lida como "nada liberado": isso esvaziaria a pasta.
    if (!Array.isArray(entregas) || !Array.isArray(empresas)) throw new Error('Resposta inesperada do OneChat.');
    const marcada = (id) => local.todas || local.empresas.includes(id);
    const conta = { novos: 0, retirados: 0, falhas: 0 };
    const avisos = new Set();
    const falhou = (e, nome) => {
        conta.falhas++;
        console.error('[oneapura]', nome, e.message);
        avisos.add(EM_USO.includes(e.code) ? `${nome}: o arquivo está em uso; nova tentativa em instantes` : `${nome}: ${mensagemDeErro(e)}`);
    };

    // A rotina reclama de pasta que não existe: cria a do mês atual e a do anterior.
    for (const e of empresas) {
        const codigo = pastaCodigoDominio(e);
        if (!codigo || !marcada(e.id)) continue;
        for (const mes of mesesDaRotina()) await fs.promises.mkdir(pastaDoMes(local.pasta, codigo, mes), { recursive: true });
    }

    const vigentes = new Map();
    for (const e of entregas) {
        if (!marcada(e.empresa)) continue;
        const codigo = pastaCodigoDominio(e.dominio);
        if (!codigo) { avisos.add(`${e.nome}: sem código da Domínio na ficha`); continue; }
        vigentes.set(`${e.empresa}|${e.mes}`, { ...e, destino: path.join(pastaDoMes(local.pasta, codigo, e.mes), NOME_ARQUIVO) });
    }

    // 1. Sai da pasta o que deixou de estar liberado, ou mudou de lugar porque o código da empresa mudou.
    for (const [chave, g] of Object.entries(local.gravados)) {
        const v = vigentes.get(chave);
        if (v && v.destino === g.caminho) continue;
        try {
            if (await retirar(local.pasta, g.caminho)) conta.retirados++;
            delete local.gravados[chave];
            gravarLocal(userId, local);
        } catch (e) {
            falhou(e, v?.nome || path.basename(path.dirname(path.dirname(g.caminho))));
        }
    }

    // 2. Entra o que foi liberado.
    for (const [chave, v] of vigentes) {
        try {
            const g = local.gravados[chave];
            // Já entregue e apagado da pasta por alguém: não volta sozinho.
            if (!(g && g.entrega === v.id && g.caminho === v.destino)) {
                const igual = (await existe(v.destino)) && (await hashArquivo(v.destino)) === v.sha256;
                if (!igual) { await colocar(local.pasta, v.destino, await baixarTxt(v)); conta.novos++; }
                local.gravados[chave] = { entrega: v.id, caminho: v.destino };
                gravarLocal(userId, local);
            }
            if (v.estado === 'liberada') await chamar({ acao: 'confirmar', entrega: v.id, sha256: v.sha256, computador: nomeComputador() });
            const outros = (await fs.promises.readdir(path.dirname(v.destino)).catch(() => [])).filter(n => n !== NOME_ARQUIVO);
            if (outros.length) avisos.add(`${v.nome}: há outro arquivo na pasta do mês, e a Domínio importaria os dois`);
        } catch (e) {
            falhou(e, v.nome);
        }
    }

    const partes = [
        conta.novos ? `${conta.novos} arquivo(s) novo(s) na pasta` : '',
        conta.retirados ? `${conta.retirados} retirado(s)` : '',
        !conta.novos && !conta.retirados && !conta.falhas ? 'Nenhum arquivo novo' : '',
        ...[...avisos].slice(0, 4),
        avisos.size > 4 ? `e mais ${avisos.size - 4} aviso(s)` : '',
    ].filter(Boolean);
    atualizarStatus({ estado: avisos.size ? 'aviso' : 'ok', mensagem: partes.join(' · '), ultima: new Date().toISOString() });
}

async function sincronizar() {
    if (rodando) { pedirDeNovo = true; return; }
    rodando = true;
    try {
        do {
            pedirDeNovo = false;
            await rodada();
        } while (pedirDeNovo);
    } catch (e) {
        atualizarStatus({ estado: 'erro', mensagem: mensagemDeErro(e) });
        console.error('[oneapura] rodada falhou:', e.message);
    } finally {
        rodando = false;
    }
}

function iniciar() {
    if (timer) clearInterval(timer);
    timer = setInterval(sincronizar, INTERVALO_MS);
    setTimeout(sincronizar, PRIMEIRA_RODADA_MS);
}

// ---------------------------------------------------------------- tela

function mensagemDeErro(e) {
    // Só falha de rede ou de sessão passa pelo classificador: para ele, erro sem resposta é sempre "sem conexão".
    if (!e.isAxiosError && !e.authFatal && !e.networkDown) {
        return e.syscall ? 'não foi possível gravar na pasta escolhida' : e.message || 'Erro inesperado.';
    }
    const tipo = classifyFailure(e);
    if (tipo === 'network') return 'Sem conexão com o OneChat.';
    if (tipo === 'auth') return 'Sessão expirada. Entre de novo na sua conta.';
    return responseErrorText(e) || e.message || 'Erro inesperado.';
}

async function obterConfig() {
    await sessao.ensureValidToken();
    const local = lerLocal(sessao.getUserId());
    const { empresas } = await chamar({ acao: 'empresas' });
    return { ativo: local.ativo, pasta: local.pasta, todas: local.todas, marcadas: local.empresas, empresas, status };
}

async function salvar({ ativo, pasta, todas, empresas }) {
    await sessao.ensureValidToken();
    const userId = sessao.getUserId();
    if (!userId) throw new Error('Sessão sem usuário');
    if (ativo && !pasta) return { ok: false, erro: 'Escolha a pasta antes de ligar.' };
    const local = lerLocal(userId);
    if (!local.computadorId) local.computadorId = crypto.randomUUID();
    // Pasta nova: grava tudo de novo nela. A antiga fica como está, para a pessoa decidir.
    if ((pasta || '') !== local.pasta) local.gravados = {};
    Object.assign(local, { ativo: !!ativo, pasta: pasta || '', todas: !!todas, empresas: Array.isArray(empresas) ? empresas : [] });
    gravarLocal(userId, local);
    if (local.ativo) setTimeout(sincronizar, 500);
    else {
        await chamar({ acao: 'parar', computador_id: local.computadorId });
        atualizarStatus({ estado: 'desligado', mensagem: '' });
    }
    return { ok: true };
}

function registrarIpc() {
    ipcMain.handle('oneapura-config', async () => {
        try { return { ok: true, dados: await obterConfig() }; }
        catch (e) { return { ok: false, erro: mensagemDeErro(e) }; }
    });
    ipcMain.handle('oneapura-salvar', async (evento, dados) => {
        // Espera a rodada em andamento: ela guarda o que gravou, e as duas escritas não podem se cruzar.
        for (let i = 0; rodando && i < 120; i++) await new Promise(r => setTimeout(r, 500));
        if (rodando) return { ok: false, erro: 'Há um arquivo sendo baixado. Tente salvar em instantes.' };
        try { return await salvar(dados || {}); }
        catch (e) { return { ok: false, erro: mensagemDeErro(e) }; }
    });
    ipcMain.handle('oneapura-sincronizar', () => { sincronizar(); return true; });
    ipcMain.handle('oneapura-abrir-pasta', async () => {
        try {
            await sessao.ensureValidToken();
            const local = lerLocal(sessao.getUserId());
            if (!local.pasta) return false;
            const dir = path.join(local.pasta, PASTA_ROTINA);
            await fs.promises.mkdir(dir, { recursive: true });
            return (await shell.openPath(dir)) === '';
        } catch (e) {
            return false;
        }
    });
}

module.exports = { registrarIpc, iniciar, sincronizar, salvar };
