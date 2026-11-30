// Painel de atendimento: fila de espera do médico, ordenada por gravidade (Manchester)
// e, na mesma cor, por ordem de chegada. Atualiza sozinho a cada poucos segundos.

const INTERVALO_ATUALIZACAO_MS = 5000;
const STATUS_NO_PAINEL = ['aguardando-medico', 'em-atendimento'];

function compararPrioridade(x, y) {
  const ox = MANCHESTER_ORDEM[x.triagem.classificacao];
  const oy = MANCHESTER_ORDEM[y.triagem.classificacao];
  if (ox !== oy) return ox - oy;
  return new Date(x.criadoEm) - new Date(y.criadoEm);
}

function renderPainel() {
  const fila = atendimentos
    // Sem triagem não há cor nem queixa: o atendimento fica fora do painel em vez de quebrá-lo.
    .filter((a) => a.triagem && STATUS_NO_PAINEL.includes(a.status))
    .sort(compararPrioridade);

  const cont = document.getElementById('painel-fila');
  cont.innerHTML = '';
  mostrar(document.getElementById('painel-empty'), fila.length === 0);

  fila.forEach((a, idx) => {
    const div = document.createElement('div');
    div.className = 'painel-item ' + a.triagem.classificacao;
    div.innerHTML = `
      <div class="pi-pos" aria-label="Posição">${idx+1}º</div>
      <div class="pi-num">${escapeHtml(a.id)}</div>
      <div class="pi-info">
        <div class="pi-nome">${escapeHtml(a.nome)}</div>
        <div class="pi-sub">Nascimento: <strong>${escapeHtml(formatarData(a.nascimento))}</strong> (${escapeHtml(calcularIdade(a.nascimento))})</div>
        <div class="pi-sub">Queixa: <strong>${escapeHtml(a.triagem.queixas)}</strong></div>
      </div>
      <div>
        ${seloManchester(a.triagem.classificacao)}
        <span class="pi-status">${escapeHtml(STATUS_LABEL[a.status])}</span>
      </div>
    `;
    cont.appendChild(div);
  });
}

async function atualizarPainel() {
  try {
    await carregarAtendimentos();
  } catch (error) {
    // carregarAtendimentos já mostrou o aviso; o painel tenta de novo na próxima rodada.
    console.error('Falha ao atualizar o painel.', error);
    return;
  }
  renderPainel();
}

window.addEventListener('DOMContentLoaded', async () => {
  await atualizarPainel();
  // Polling: o servidor não avisa mudanças, então o painel pede a lista de novo
  // a cada INTERVALO_ATUALIZACAO_MS para mostrar quem chegou ou foi atendido.
  setInterval(atualizarPainel, INTERVALO_ATUALIZACAO_MS);
});
