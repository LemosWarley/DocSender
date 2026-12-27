// Tela "Arquivos do OneApura". Usa o que o renderer.js deixa no escopo global ($, showToast, mostrarCaminho, isConnected,
// SPINNER) e os auxiliares de notas-tela.js (formatarDocumento, semAcento). A rede e as pastas são de main/oneapura.js.
// Configuração própria, deste computador: não lê nem altera a de "Baixar notas".

const oneapura = { carregado: false, carregando: false, sujo: false, ativo: false, pasta: '', todas: true, marcadas: new Set(), empresas: [], busca: '', status: null };

function avisoOneapura(texto) {
    $('oneapuraAviso').textContent = texto || '';
    $('oneapuraAviso').style.display = texto ? 'block' : 'none';
    $('oneapuraConteudo').style.display = texto ? 'none' : 'block';
}

function renderStatusOneapura() {
    const el = $('oneapuraStatus');
    const s = oneapura.status;
    if (oneapura.sujo) { el.textContent = 'Há alterações não salvas.'; return; }
    if (!oneapura.ativo) { el.textContent = 'Desligado.'; return; }
    if (!s || ['parado', 'desligado'].includes(s.estado)) { el.textContent = 'Ligado. A primeira busca acontece em instantes.'; return; }
    if (s.estado === 'sincronizando') { el.textContent = s.mensagem; return; }
    const quando = s.ultima ? `Última busca: ${new Date(s.ultima).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : '';
    el.textContent = [quando, s.mensagem].filter(Boolean).join(' · ');
}

function renderOneapura() {
    $('chkOneapuraAtivo').checked = oneapura.ativo;
    $('chkOneapuraTodas').checked = oneapura.todas;
    mostrarCaminho($('oneapuraPasta'), oneapura.pasta);
    $('oneapuraCaminho').textContent = `${oneapura.pasta || 'Pasta escolhida'}\\OneApura`;
    $('oneapuraContagem').textContent = oneapura.empresas.length
        ? `${oneapura.todas ? oneapura.empresas.length : oneapura.empresas.filter(e => oneapura.marcadas.has(e.id)).length}/${oneapura.empresas.length}` : '';
    const lista = $('oneapuraLista');
    lista.textContent = '';
    if (!oneapura.empresas.length) {
        const vazio = document.createElement('div');
        vazio.className = 'empty';
        const forte = document.createElement('strong');
        forte.textContent = 'Nenhuma empresa com código da Domínio';
        const span = document.createElement('span');
        span.textContent = 'Informe o código e o apelido na ficha da empresa, no OneChat.';
        vazio.append(forte, span);
        lista.appendChild(vazio);
    }
    const termo = semAcento(oneapura.busca);
    const digitos = termo.replace(/\D/g, '');
    for (const e of oneapura.empresas) {
        if (termo && !semAcento(`${e.nome} ${e.codigo}-${e.apelido}`).includes(termo) && !(digitos && e.documento.includes(digitos))) continue;
        const ligada = oneapura.todas || oneapura.marcadas.has(e.id);
        const linha = document.createElement('div');
        linha.className = `notas-linha${ligada ? '' : ' is-off'}`;
        const marca = document.createElement('label');
        marca.className = 'notas-marca';
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = ligada;
        chk.disabled = oneapura.todas;
        chk.addEventListener('change', () => {
            if (chk.checked) oneapura.marcadas.add(e.id); else oneapura.marcadas.delete(e.id);
            mudouOneapura();
        });
        const nome = document.createElement('div');
        nome.className = 'notas-nome';
        const titulo = document.createElement('strong');
        titulo.textContent = e.nome || e.apelido;
        const doc = document.createElement('small');
        doc.textContent = `${e.codigo}-${e.apelido} · ${formatarDocumento(e.documento)}`;
        nome.append(titulo, doc);
        marca.append(chk, nome);
        linha.appendChild(marca);
        lista.appendChild(linha);
    }
    renderStatusOneapura();
}

function mudouOneapura() {
    oneapura.sujo = true;
    renderOneapura();
}

async function abrirTelaOneapura() {
    if (!isConnected) { avisoOneapura('Entre na sua conta para receber os arquivos do OneApura.'); return; }
    if (oneapura.carregando || (oneapura.carregado && oneapura.sujo)) return;
    oneapura.carregando = true;
    if (!oneapura.carregado) avisoOneapura('Carregando…');
    try {
        const r = await window.electronAPI.oneapuraConfig();
        if (!r.ok) { avisoOneapura(r.erro || 'Não foi possível carregar.'); return; }
        const d = r.dados;
        Object.assign(oneapura, { ativo: d.ativo, pasta: d.pasta, todas: d.todas, marcadas: new Set(d.marcadas), empresas: d.empresas, status: d.status, sujo: false, carregado: true });
        avisoOneapura('');
        renderOneapura();
    } finally {
        oneapura.carregando = false;
    }
}

async function salvarOneapura() {
    if (oneapura.ativo && !oneapura.pasta) { showToast('Escolha a pasta antes de ligar.', 'warning'); return; }
    if (oneapura.ativo && !oneapura.todas && !oneapura.marcadas.size) { showToast('Marque ao menos uma empresa.', 'warning'); return; }
    const btn = $('btnOneapuraSalvar');
    btn.disabled = true;
    btn.innerHTML = `${SPINNER} Salvando...`;
    try {
        const r = await window.electronAPI.oneapuraSalvar({ ativo: oneapura.ativo, pasta: oneapura.pasta, todas: oneapura.todas, empresas: [...oneapura.marcadas] });
        if (!r.ok) { showToast(r.erro || 'Não foi possível salvar.', 'error', 6000); return; }
        oneapura.sujo = false;
        showToast(oneapura.ativo ? 'Salvo. A busca começa em instantes.' : 'Salvo. O recebimento está desligado.', 'success');
        renderStatusOneapura();
    } finally {
        btn.disabled = false;
        btn.textContent = 'Salvar';
    }
}

$('chkOneapuraAtivo').addEventListener('change', (e) => { oneapura.ativo = e.target.checked; mudouOneapura(); });
$('chkOneapuraTodas').addEventListener('change', (e) => { oneapura.todas = e.target.checked; mudouOneapura(); });
$('btnOneapuraPasta').addEventListener('click', async () => {
    const f = await window.electronAPI.selectFolder();
    if (f) { oneapura.pasta = f; mudouOneapura(); }
});
$('oneapuraBusca').addEventListener('input', (e) => { oneapura.busca = e.target.value; renderOneapura(); });
$('btnOneapuraSalvar').addEventListener('click', salvarOneapura);
$('btnOneapuraSincronizar').addEventListener('click', async () => {
    if (oneapura.sujo) { showToast('Salve as alterações antes.', 'warning'); return; }
    if (!oneapura.ativo) { showToast('Ligue o recebimento e salve antes.', 'warning'); return; }
    await window.electronAPI.oneapuraSincronizar();
    showToast('Procurando arquivos liberados…', 'info');
});
$('btnOneapuraAbrirPasta').addEventListener('click', async () => {
    if (!(await window.electronAPI.oneapuraAbrirPasta())) showToast('Escolha e salve a pasta primeiro.', 'warning');
});
window.electronAPI.onOneapuraStatus((s) => {
    oneapura.status = s;
    if (oneapura.carregado) renderStatusOneapura();
});
