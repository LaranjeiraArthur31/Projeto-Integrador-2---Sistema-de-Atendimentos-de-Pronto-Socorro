// Tela da recepção: cadastra o paciente na chegada (gera o atendimento), edita os
// dados do paciente e cancela atendimentos que o médico ainda não confirmou.

const STATUS_EDITAVEIS = ['aguardando-triagem', 'aguardando-medico', 'em-atendimento'];
const TEXTO_BOTAO_GERAR = 'Gerar Atendimento';
const TEXTO_BOTAO_SALVAR = 'Salvar Alterações';

// Campo do formulário (id do input) -> nome do campo enviado à API.
const CAMPOS_PACIENTE = {
  nome: 'rec-nome', nascimento: 'rec-nascimento', sexo: 'rec-sexo', rg: 'rec-rg', cpf: 'rec-cpf',
  pai: 'rec-pai', mae: 'rec-mae', endereco: 'rec-endereco', telefone: 'rec-telefone'
};

const formRecepcao = document.getElementById('form-recepcao');
const botaoEnviar = document.getElementById('rec-submit');
const campoBusca = document.getElementById('rec-busca');
const corpoTabela = document.querySelector('#tabela-recepcao tbody');
const modalVer = document.getElementById('modal-ver');
let focoAntesDoVer = null;

/* ---------------- Formulário ---------------- */

function lerDadosPaciente() {
  const dados = {};
  for (const [campo, id] of Object.entries(CAMPOS_PACIENTE)) {
    dados[campo] = document.getElementById(id).value.trim();
  }
  return dados;
}

function preencherFormulario(atendimento) {
  for (const [campo, id] of Object.entries(CAMPOS_PACIENTE)) {
    document.getElementById(id).value = atendimento[campo] || '';
  }
}

// "Limpar" (reset) sempre sai do modo de edição.
function sairModoEdicao() {
  delete formRecepcao.dataset.editId;
  botaoEnviar.textContent = TEXTO_BOTAO_GERAR;
}

// Botão "Gerar Atendimento" / "Salvar Alterações": o mesmo submit cria ou edita,
// conforme o formulário esteja em modo de edição (data-edit-id).
async function enviarFormulario(evento) {
  // Impede o envio padrão do navegador (que recarregaria a página); quem envia é o fetch.
  evento.preventDefault();
  const codigo = formRecepcao.dataset.editId;
  try {
    const salvo = codigo
      ? await apiAlterarPaciente(codigo, lerDadosPaciente())
      : await apiCriarAtendimento(lerDadosPaciente());
    guardarAtendimento(salvo);
    formRecepcao.reset();
    renderRecepcao();
    toast(`Atendimento ${salvo.id} ${codigo ? 'atualizado' : 'gerado'}.`);
  } catch (error) {
    avisarErro('Não foi possível salvar', error);
  }
}

/* ---------------- Lista ---------------- */

function botoesDaLinha(a) {
  const ver = `<button type="button" class="btn btn-secondary btn-sm" data-acao="ver" data-id="${escapeHtml(a.id)}">Ver</button>`;
  if (!STATUS_EDITAVEIS.includes(a.status)) return ver;
  return ver
    + `<button type="button" class="btn btn-secondary btn-sm" data-acao="editar" data-id="${escapeHtml(a.id)}">Editar</button>`
    + `<button type="button" class="btn btn-danger btn-sm" data-acao="cancelar" data-id="${escapeHtml(a.id)}">Cancelar</button>`;
}

function renderRecepcao() {
  const termo = (campoBusca.value || '').toLowerCase();
  const lista = atendimentos.filter((a) =>
    a.nome.toLowerCase().includes(termo) || a.id.toLowerCase().includes(termo)
  );
  document.getElementById('rec-total').textContent = atendimentos.length + ' atendimento(s) no total';
  mostrar(document.getElementById('rec-empty'), lista.length === 0);

  corpoTabela.innerHTML = '';
  lista.forEach((a) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${escapeHtml(a.id)}</strong></td>
      <td>${escapeHtml(a.nome)}</td>
      <td>${a.nascimento ? escapeHtml(formatarData(a.nascimento)) : '-'}</td>
      <td>${escapeHtml(a.cpf || '-')}</td>
      <td><span class="badge ${escapeHtml(a.status)}">${escapeHtml(STATUS_LABEL[a.status])}</span></td>
      <td>${botoesDaLinha(a)}</td>
    `;
    corpoTabela.appendChild(tr);
  });
}

/* ---------------- Ações da tabela ---------------- */

// Valor já escapado aqui: o resultado pode ir direto para o innerHTML.
function linhaDetalhe(rotulo, valor, html = false) {
  const conteudo = html ? valor : escapeHtml(valor === undefined || valor === null || valor === '' ? '-' : valor);
  return `<div class="detail-row"><span>${escapeHtml(rotulo)}</span><span>${conteudo}</span></div>`;
}

function detalhesTriagem(t) {
  return '<h4>Triagem</h4>'
    + linhaDetalhe('Pressão arterial', t.pa)
    + linhaDetalhe('Temperatura', t.temp ? `${t.temp} °C` : '')
    + linhaDetalhe('Batimentos', t.bpm ? `${t.bpm} bpm` : '')
    + linhaDetalhe('Queixas', t.queixas)
    + linhaDetalhe('Classificação', seloManchester(t.classificacao), true);
}

function detalhesMedico(m) {
  return '<h4>Atendimento médico</h4>'
    + linhaDetalhe('Diagnóstico', m.diagnostico)
    + linhaDetalhe('Medicações', m.medicacoes)
    + linhaDetalhe('Observações', m.observacoes);
}

// Detalhes do atendimento num painel na própria página (sem alert).
function verAtendimento(id) {
  const a = buscarAtendimentoLocal(id);
  if (!a) return;
  const nascimento = a.nascimento ? `${formatarData(a.nascimento)} (${calcularIdade(a.nascimento)})` : '-';
  let html = linhaDetalhe('Paciente', a.nome)
    + linhaDetalhe('Nascimento', nascimento)
    + linhaDetalhe('CPF', a.cpf)
    + linhaDetalhe('RG', a.rg)
    + linhaDetalhe('Nome do pai', a.pai)
    + linhaDetalhe('Nome da mãe', a.mae)
    + linhaDetalhe('Endereço', a.endereco)
    + linhaDetalhe('Telefone', a.telefone)
    + linhaDetalhe('Status', STATUS_LABEL[a.status]);
  if (a.triagem) html += detalhesTriagem(a.triagem);
  if (a.medico) html += detalhesMedico(a.medico);
  document.getElementById('ver-titulo').textContent = 'Atendimento ' + a.id;
  document.getElementById('ver-conteudo').innerHTML = html;
  focoAntesDoVer = document.activeElement;
  modalVer.classList.add('show');
  document.getElementById('ver-fechar').focus();
}

function fecharVer() {
  if (!modalVer.classList.contains('show')) return;
  modalVer.classList.remove('show');
  if (focoAntesDoVer && focoAntesDoVer.focus) focoAntesDoVer.focus();
}

function editarAtendimento(id) {
  const a = buscarAtendimentoLocal(id);
  if (!a) return;
  preencherFormulario(a);
  formRecepcao.dataset.editId = id;
  botaoEnviar.textContent = TEXTO_BOTAO_SALVAR;
  toast(`Editando atendimento ${id}. Ajuste os dados e clique em "${TEXTO_BOTAO_SALVAR}" (ou "Limpar" para desistir).`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function cancelarAtendimento(id) {
  const ok = await confirmarModal('Cancelar atendimento',
    `Deseja realmente cancelar o atendimento ${id}? Essa ação não poderá ser desfeita.`);
  if (!ok || !buscarAtendimentoLocal(id)) return;
  try {
    await apiCancelarAtendimento(id);
    await carregarAtendimentos();
    renderRecepcao();
    toast('Atendimento ' + id + ' cancelado.');
  } catch (error) {
    avisarErro('Não foi possível cancelar', error);
  }
}

/* ---------------- Eventos ---------------- */

formRecepcao.addEventListener('submit', enviarFormulario);
formRecepcao.addEventListener('reset', sairModoEdicao);
campoBusca.addEventListener('input', renderRecepcao);
aoClicarAcao(corpoTabela, { ver: verAtendimento, editar: editarAtendimento, cancelar: cancelarAtendimento });
document.getElementById('ver-fechar').addEventListener('click', fecharVer);
modalVer.addEventListener('click', (e) => { if (e.target === modalVer) fecharVer(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharVer(); });

window.addEventListener('DOMContentLoaded', async () => {
  try {
    await Promise.all([carregarAtendimentos(), mostrarProfissionalDaSessao('rec-profissional')]);
  } catch (error) {
    // carregarAtendimentos já avisou o usuário; aqui só não desenha a lista.
    console.error('Falha ao abrir a recepção.', error);
    return;
  }
  renderRecepcao();
});
