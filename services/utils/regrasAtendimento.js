// Regras do fluxo do atendimento: recepção -> triagem -> médico -> alta.
// Recebem o atendimento como está no banco e o que o usuário quer gravar.
import { dadosInvalidos } from './erros.js';
import { STATUS_TELA_PARA_BANCO } from './constantes.js';

const STATUS_ENCERRADOS = ['confirmado', 'cancelado'];
const STATUS_NA_FILA_MEDICA = ['aguardando-medico', 'em-atendimento'];
const STATUS_DA_CONSULTA = ['em-atendimento', 'confirmado'];

export function statusParaBanco(status) {
  const statusBanco = STATUS_TELA_PARA_BANCO[status];
  if (!statusBanco) throw dadosInvalidos('Status de atendimento inválido');
  return statusBanco;
}

export function garantirAlteravel(atendimento) {
  if (STATUS_ENCERRADOS.includes(atendimento.status)) {
    throw dadosInvalidos('Atendimentos finalizados ou cancelados não podem ser alterados');
  }
}

// A enfermagem só tria quem aguarda triagem, e a triagem sempre encaminha ao médico.
export function garantirTriagemPermitida(atendimento, dados) {
  if (atendimento.status !== 'aguardando-triagem' || !dados.triagem || dados.status !== 'aguardando-medico') {
    throw dadosInvalidos('A triagem exige um atendimento aguardando triagem e deve encaminhá-lo ao médico');
  }
}

// O médico só atende quem já foi triado e está na fila médica.
export function garantirConsultaPermitida(atendimento, dados) {
  if (!atendimento.triagem || !STATUS_NA_FILA_MEDICA.includes(atendimento.status) ||
      !dados.medico || !STATUS_DA_CONSULTA.includes(dados.status)) {
    throw dadosInvalidos('A consulta exige triagem concluída e status de atendimento médico ou alta');
  }
}

// Na alta as medicações são obrigatórias (como na tela); sem medicação, "Nenhuma".
export function garantirMedicacoesNaAlta(statusBanco, medicacoes) {
  if (statusBanco === 'FINALIZADO' && (typeof medicacoes !== 'string' || medicacoes.trim() === '')) {
    throw dadosInvalidos('Informe as medicações prescritas para dar alta (se não houver, escreva "Nenhuma")');
  }
}

export const erroCancelamentoFinalizado = () =>
  dadosInvalidos('Atendimentos já confirmados pelo médico não podem ser cancelados');
