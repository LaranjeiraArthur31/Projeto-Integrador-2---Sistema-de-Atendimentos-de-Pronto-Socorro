// Tela da triagem: a enfermagem escolhe um paciente da fila, registra os sinais vitais
// e a classificação de Manchester, e o atendimento segue para o médico.

const cardFormulario = document.getElementById('card-form-triagem');
const formTriagem = document.getElementById('form-triagem');
const campoCodigo = document.getElementById('triagem-atendimento-id');
const corpoFila = document.querySelector('#tabela-triagem-fila tbody');

function renderFila() {
  const fila = atendimentos.filter((a) => a.status === 'aguardando-triagem');
  mostrar(document.getElementById('triagem-fila-empty'), fila.length === 0);
  corpoFila.innerHTML = '';
  fila.forEach((a) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${escapeHtml(a.id)}</strong></td>
      <td>${escapeHtml(a.nome)}</td>
      <td>${escapeHtml(new Date(a.criadoEm).toLocaleString('pt-BR'))}</td>
      <td><button type="button" class="btn btn-primary btn-sm" data-acao="triar" data-id="${escapeHtml(a.id)}">Iniciar Triagem</button></td>
    `;
    corpoFila.appendChild(tr);
  });
}

function renderFeitas() {
  const feitas = atendimentos.filter((a) => a.triagem);
  const corpo = document.getElementById('tabela-triagem-feitas');
  mostrar(document.getElementById('triagem-feitas-empty'), feitas.length === 0);
  corpo.innerHTML = '';
  feitas.forEach((a) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${escapeHtml(a.id)}</strong></td>
      <td>${escapeHtml(a.nome)}</td>
      <td>${seloManchester(a.triagem.classificacao)}</td>
      <td>${escapeHtml(a.triagem.queixas)}</td>
    `;
    corpo.appendChild(tr);
  });
}

function renderTriagem() {
  renderFila();
  renderFeitas();
}

function abrirTriagem(id) {
  const a = buscarAtendimentoLocal(id);
  if (!a) return;
  formTriagem.reset();
  campoCodigo.value = id;
  document.getElementById('triagem-paciente-nome').textContent = `${a.nome} (${a.id})`;
  mostrar(cardFormulario, true);
  cardFormulario.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function lerTriagem() {
  return {
    pa: document.getElementById('tri-pa').value.trim(),
    temp: document.getElementById('tri-temp').value.trim(),
    bpm: document.getElementById('tri-bpm').value.trim(),
    queixas: document.getElementById('tri-queixas').value.trim(),
    classificacao: document.getElementById('tri-classificacao').value
  };
}

async function concluirTriagem(evento) {
  // Sem preventDefault o navegador recarregaria a página ao enviar o formulário.
  evento.preventDefault();
  const codigo = campoCodigo.value;
  if (!buscarAtendimentoLocal(codigo)) return;
  try {
    guardarAtendimento(await apiRegistrarTriagem(codigo, lerTriagem()));
  } catch (error) {
    avisarErro('Não foi possível salvar', error);
    return;
  }
  mostrar(cardFormulario, false);
  renderTriagem();
  toast('Triagem do atendimento ' + codigo + ' concluída.');
}

formTriagem.addEventListener('submit', concluirTriagem);
document.getElementById('btn-cancelar-triagem').addEventListener('click', () => mostrar(cardFormulario, false));
aoClicarAcao(corpoFila, { triar: abrirTriagem });

window.addEventListener('DOMContentLoaded', async () => {
  try {
    await Promise.all([carregarAtendimentos(), mostrarProfissionalDaSessao('tri-profissional')]);
  } catch (error) {
    console.error('Falha ao abrir a triagem.', error);
    return;
  }
  renderTriagem();
});
