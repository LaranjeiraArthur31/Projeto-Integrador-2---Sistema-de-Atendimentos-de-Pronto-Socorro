// Tela do médico: escolhe o próximo paciente triado (por gravidade), consulta os dados
// da triagem e registra diagnóstico e medicações, dando alta ao paciente.

const selectFila = document.getElementById('medico-select-atendimento');
const detalhe = document.getElementById('medico-detalhe');
const formMedico = document.getElementById('form-medico');

// Fila do médico: só quem já foi triado, do mais grave (vermelho) ao menos grave (azul).
function renderMedico() {
  const selecionado = selectFila.value;
  selectFila.innerHTML = '<option value="">Selecione um paciente aguardando atendimento...</option>';

  const fila = atendimentos
    .filter((a) => a.status === 'aguardando-medico' && a.triagem)
    .sort((x, y) => MANCHESTER_ORDEM[x.triagem.classificacao] - MANCHESTER_ORDEM[y.triagem.classificacao]);

  fila.forEach((a) => {
    const opcao = document.createElement('option');
    opcao.value = a.id;
    opcao.textContent = `${a.id} — ${a.nome} (${MANCHESTER_LABEL[a.triagem.classificacao]})`;
    selectFila.appendChild(opcao);
  });

  if (fila.some((a) => a.id === selecionado)) selectFila.value = selecionado;
  else mostrar(detalhe, false);

  renderConfirmados();
}

function mostrarDetalhe() {
  const id = selectFila.value;
  const a = buscarAtendimentoLocal(id);
  if (!id || !a) { mostrar(detalhe, false); return; }

  document.getElementById('md-numero').textContent = a.id;
  document.getElementById('md-nome').textContent = a.nome;
  document.getElementById('md-nasc').textContent = `${formatarData(a.nascimento)} (${calcularIdade(a.nascimento)})`;
  document.getElementById('md-classificacao').innerHTML = seloManchester(a.triagem.classificacao);
  document.getElementById('md-vitais').textContent = `${a.triagem.pa} · ${a.triagem.temp}°C · ${a.triagem.bpm} bpm`;
  document.getElementById('md-queixas').textContent = a.triagem.queixas;

  formMedico.reset();
  detalhe.dataset.id = id;
  mostrar(detalhe, true);
}

function lerConsulta() {
  return {
    diagnostico: document.getElementById('md-diagnostico').value.trim(),
    medicacoes: document.getElementById('md-medicacoes').value.trim(),
    observacoes: document.getElementById('md-observacoes').value.trim()
  };
}

async function confirmarAtendimento(evento) {
  // Impede o recarregamento da página: o envio é feito pela API.
  evento.preventDefault();
  const codigo = detalhe.dataset.id;
  if (!buscarAtendimentoLocal(codigo)) return;
  try {
    guardarAtendimento(await apiRegistrarConsulta(codigo, lerConsulta()));
  } catch (error) {
    avisarErro('Não foi possível salvar', error);
    return;
  }
  mostrar(detalhe, false);
  toast('Atendimento ' + codigo + ' confirmado.');
  renderMedico();
}

function renderConfirmados() {
  const confirmados = atendimentos.filter((a) => a.status === 'confirmado' && a.triagem);
  const corpo = document.getElementById('tabela-confirmados');
  mostrar(document.getElementById('confirmados-empty'), confirmados.length === 0);
  corpo.innerHTML = '';
  confirmados.forEach((a) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${escapeHtml(a.id)}</strong></td>
      <td>${escapeHtml(a.nome)}</td>
      <td>${seloManchester(a.triagem.classificacao)}</td>
      <td>${escapeHtml(a.medico?.medicacoes)}</td>
    `;
    corpo.appendChild(tr);
  });
}

selectFila.addEventListener('change', mostrarDetalhe);
formMedico.addEventListener('submit', confirmarAtendimento);

window.addEventListener('DOMContentLoaded', async () => {
  try {
    await Promise.all([carregarAtendimentos(), mostrarProfissionalDaSessao('md-profissional')]);
  } catch (error) {
    console.error('Falha ao abrir o atendimento médico.', error);
    return;
  }
  renderMedico();
});
